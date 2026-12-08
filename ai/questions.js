import { quizQuestions as fallbackBank } from "../quiz/questions.js";
import { isCleanLanguage, normalizeFa } from "./langcheck.js";
import { getProviders, raceProviders } from "./llm.js";

// ترتیب کار:
//  1) دو درخواست موازی (هر کدام ۱۰ سؤال)؛ هر درخواست روی همهٔ ارائه‌دهنده‌ها «مسابقهٔ تأخیری» می‌شود
//     (Gemini lite فوراً؛ اگر کند/خراب بود Gemini 3.8 و بعد Cloudflare همزمان وارد می‌شوند)
//  2) اگر کم آمد: یک دور دیگر فقط برای باقی‌مانده
//  3) اگر باز هم کم آمد: سؤال‌های ثابت (فارسی/انگلیسی مستقیم، بقیه با AI ترجمه)
// کل کار باید زیر ۳۰ ثانیهٔ waitUntil تمام شود.
const TOTAL_BUDGET_MS = 25000;

export const LANG_NAMES = {
  en: "English",
  fa: "Persian (Farsi, Persian script)",
  ru: "Russian",
  zh: "Simplified Chinese",
  ja: "Japanese",
  it: "Italian"
};

const THEMES = [
  "emotional world: feelings, stress, setbacks, mood, self-awareness, inner life",
  "social life: friendships, relationships, communication, conflict, behavior in groups",
  "thinking style: decision making, problem solving, creativity, curiosity, handling uncertainty",
  "drive and lifestyle: work style, goals, motivation, time management, habits, values"
];

const FLAVORS = [
  "everyday situations",
  "imaginative 'what if' scenarios",
  "travel and adventure",
  "unexpected surprises and small emergencies",
  "weekends and free-time choices",
  "situations with friends or family",
  "a creative challenge",
  "a big life change",
  "a day at work or study",
  "a party, trip or event with other people",
  "being alone at home with nothing planned",
  "a difficult conversation"
];

function pick(arr, n) {
  return [...arr].sort(() => Math.random() - 0.5).slice(0, n);
}

function clean(s, max, lang) {
  if (typeof s !== "string") return "";
  if (lang === "fa") s = normalizeFa(s);
  return s
    .trim()
    .replace(/^["«»]+|["«»]+$/g, "")
    .replace(/^[A-Da-d][\)\.\:]\s+/, "")
    .slice(0, max)
    .trim();
}

// بررسی سخت‌گیرانهٔ زبان (برای سازگاری با personality.js همین نام export می‌شود)
export function inLanguage(text, lang) {
  return isCleanLanguage(text, lang);
}

function parseBatch(text, lang) {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end <= start) return [];

  let arr;
  try {
    arr = JSON.parse(text.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];

  const out = [];
  for (const it of arr) {
    const question = clean(it?.q, 220, lang);
    const A = clean(it?.A, 140, lang);
    const B = clean(it?.B, 140, lang);
    const C = clean(it?.C, 140, lang);
    const D = clean(it?.D, 140, lang);
    if (!question || !A || !B || !C || !D) continue;
    if (new Set([A, B, C, D]).size < 4) continue;
    if (![question, A, B, C, D].every((t) => isCleanLanguage(t, lang))) {
      console.error(`Rejected mixed-language question (${lang}): ${question}`);
      continue;
    }
    out.push({ question, options: { A, B, C, D } });
  }
  return out;
}

function buildPrompt(themes, count, lang) {
  const language = LANG_NAMES[lang] || LANG_NAMES.en;
  const flavors = pick(FLAVORS, 4).join("; ");
  const seed = Math.floor(Math.random() * 1e9);

  const themeBlock =
    themes.length === 1
      ? `Theme: ${themes[0]}`
      : `Themes (spread the questions evenly across these ${themes.length} themes and mix them, so the same theme never appears twice in a row):\n` +
        themes.map((t, i) => `${i + 1}. ${t}`).join("\n");

  const system = `You write engaging multiple-choice questions for a personality quiz.
Write EVERYTHING in ${language}: every single word of every question and option must be in ${language}.
NEVER mix in words from any other language or script (no English, Chinese, Japanese, Russian, Thai, French or any other). If you do not know a word in ${language}, rephrase the sentence with simpler ${language} words.
Output ONLY valid JSON, with no markdown fences and no commentary.`;

  const user = `Create exactly ${count} ORIGINAL personality-quiz questions.

${themeBlock}
Use scenarios inspired by: ${flavors}
Variety seed (use it to be unpredictable): ${seed}

Rules:
- Each question is short (max 120 characters), vivid, fun to read, and starts with ONE fitting emoji.
- Each question has exactly 4 options (A, B, C, D), each max 80 characters, ending with ONE fitting emoji.
- The 4 options must express clearly DIFFERENT personality tendencies (for example introverted vs extraverted, analytical vs intuitive, cautious vs spontaneous, empathetic vs independent). There is no right or wrong answer and no option should sound negative or judgmental.
- All ${count} questions must be different from each other and not generic or cliche.
- Do NOT put "A)" or "B)" prefixes inside the option texts.

Return exactly this JSON structure:
[{"q":"question text","A":"option","B":"option","C":"option","D":"option"}, ...${count} items...]`;

  return { system, user };
}

// زبان‌های CJK و روسی توکنایز و تولید کندتری دارند → تایم‌اوت بیشتر
const AI_TIMEOUTS = { en: 13000, fa: 13000, it: 18000, ru: 20000, zh: 25000, ja: 25000 };
const aiTimeout = (lang) => AI_TIMEOUTS[lang] || 20000;

// مدت صبر قبل از اینکه ارائه‌دهندهٔ پشتیبان همزمان شروع کند (زبان‌های کندتر بیشتر)
const hedgeFor = (lang) => (lang === "ru" || lang === "zh" || lang === "ja" ? 9000 : 7000);

async function askForQuestions(providers, themes, count, lang, deadline) {
  const { system, user } = buildPrompt(themes, count, lang);
  try {
    return await raceProviders(
      providers,
      async (p, remaining) => {
        const text = await p.run(system, user, {
          maxTokens: p.kind === "cf" ? Math.min(4000, 300 * count + 800) : Math.min(8000, 600 * count + 1500),
          temperature: 0.7,
          json: true,
          timeoutMs: Math.min(aiTimeout(lang), remaining)
        });
        const out = parseBatch(text, lang).slice(0, count);
        if (out.length === 0) throw new Error("no valid questions in output");
        return out;
      },
      { deadline, hedgeMs: hedgeFor(lang) }
    );
  } catch (err) {
    console.error(`Question batch failed (${lang}):`, err?.message || err);
    return [];
  }
}

// سؤال‌های ثابت فقط فارسی و انگلیسی دارند؛ برای بقیهٔ زبان‌ها با AI ترجمه می‌شوند.
// هرگز متن انگلیسی به‌عنوان جایگزین برنمی‌گردد.
async function translateGroup(items, lang, providers, deadline) {
  const language = LANG_NAMES[lang];
  const payload = items.map((x) => ({
    q: x.question,
    A: x.options.A,
    B: x.options.B,
    C: x.options.C,
    D: x.options.D
  }));
  const system = `You are a professional translator. Translate EVERYTHING into ${language}: every single word must be in ${language}, never leave any English word. Keep the emojis. Output ONLY valid JSON (same structure, same order, same number of items), no markdown fences, no commentary.`;

  try {
    return await raceProviders(
      providers,
      async (p, remaining) => {
        const text = await p.run(system, JSON.stringify(payload), {
          maxTokens: p.kind === "cf" ? 3500 : 4000,
          temperature: 0.2,
          json: true,
          timeoutMs: Math.min(aiTimeout(lang), remaining)
        });
        const out = parseBatch(text, lang);
        if (out.length === 0) throw new Error("no valid translated items");
        return out;
      },
      { deadline, hedgeMs: hedgeFor(lang) }
    );
  } catch (err) {
    console.error(`Fallback translation failed (${lang}):`, err?.message || err);
    return [];
  }
}

async function fallbackQuestions(lang, providers, need, deadline) {
  const chosen = pick(fallbackBank, Math.min(need, fallbackBank.length));

  if (lang === "fa") {
    return chosen.map((x) => ({
      question: x.question.fa,
      options: { A: x.options.A.fa, B: x.options.B.fa, C: x.options.C.fa, D: x.options.D.fa }
    }));
  }

  const en = chosen.map((x) => ({
    question: x.question.en,
    options: { A: x.options.A.en, B: x.options.B.en, C: x.options.C.en, D: x.options.D.en }
  }));
  if (lang === "en") return en;

  // گروه‌های ۵تایی به‌صورت موازی؛ هر گروه خودش به‌ترتیب CF → Gemini را امتحان می‌کند
  const size = 5;
  const groups = [];
  for (let i = 0; i < en.length; i += size) groups.push(en.slice(i, i + size));

  const results = await Promise.all(groups.map((g) => translateGroup(g, lang, providers, deadline)));
  return results.flat();
}

/**
 * @param {string} lang
 * @param {object} envOrAI  env کامل Worker (شامل AI و GEMINI_API_KEY) یا فقط env.AI
 * @param {number} total
 */
export async function generateQuestions(lang, envOrAI, total = 20) {
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const providers = getProviders(envOrAI);
  console.log(`Question providers: ${providers.map((p) => p.label).join(", ") || "none"}`);

  const result = [];
  const seen = new Set();
  const add = (list) => {
    for (const q of list) {
      if (result.length >= total) break;
      if (!seen.has(q.question)) {
        seen.add(q.question);
        result.push(q);
      }
    }
  };

  // دور اول: دو درخواست موازی، هر کدام نصف سؤال‌ها با دو موضوع (زمان تولید نصف می‌شود)
  const half = Math.ceil(total / 2);
  const parts = [
    { count: half, themes: THEMES.slice(0, 2) },
    { count: total - half, themes: THEMES.slice(2, 4) }
  ].filter((x) => x.count > 0);
  const [a, b = []] = await Promise.all(parts.map((x) => askForQuestions(providers, x.themes, x.count, lang, deadline)));
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]) add([a[i]]);
    if (b[i]) add([b[i]]);
  }

  // دور دوم: فقط برای باقی‌مانده
  if (result.length < total && deadline - Date.now() > 7000) {
    add(await askForQuestions(providers, THEMES, total - result.length, lang, deadline));
  }

  const generated = result.length;

  // سؤال‌های ثابت (فارسی/انگلیسی فوری؛ بقیه ترجمه‌شده و اعتبارسنجی‌شده)
  if (result.length < total && (lang === "fa" || lang === "en" || deadline - Date.now() > 5000)) {
    add(await fallbackQuestions(lang, providers, total - result.length, deadline));
  }

  // آخرین سد دفاعی: هر سؤالی که به زبان انتخابی نباشد حذف می‌شود
  const safe = result.filter((q) =>
    [q.question, q.options.A, q.options.B, q.options.C, q.options.D].every((t) => isCleanLanguage(t, lang))
  );
  if (safe.length < result.length) {
    console.error(`Dropped ${result.length - safe.length} off-language questions (${lang})`);
  }

  if (safe.length === 0) throw new Error(`No valid questions in language: ${lang}`);

  console.log(`Questions (${lang}): ${generated} from AI, ${safe.length - Math.min(generated, safe.length)} from fallback`);
  return safe.slice(0, total);
}
