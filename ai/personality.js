import { inLanguage } from "./questions.js";
import { normalizeFa } from "./langcheck.js";
import { getProviders, raceProviders } from "./llm.js";

// ترتیب: Gemini lite ← Gemini 3.8 ← Gemini 3.1-lite ← Workers AI. «مسابقهٔ تأخیری»: اولی فوراً شروع می‌کند؛
// اگر کند بود یا خطا داد، بعدی همزمان وارد می‌شود و اولین نتیجهٔ معتبر برنده است.
// کل waitUntil حدود ۳۰ ثانیه است؛ تحلیل حداکثر ۱۸ ثانیه، بقیه برای ساخت تصویر گل.
const TOTAL_BUDGET_MS = 18000;
const HEDGE_MS = 7000;
const ATTEMPT_MS = { gemini: 16000, cf: 15000 };

// خروجی کوتاه‌تر = سریع‌تر (قبلاً ۱۸۰۰ بود؛ متن نهایی حداکثر ~۸۴۰ کاراکتر است)
const MAX_TOKENS = { default: 900, fa: 1300, ru: 1100, zh: 800, ja: 900 };

// عنوان بخش‌ها را «کد» می‌گذارد نه مدل؛ پس همیشه به زبان درست است.
const TITLES = {
  en: ["🌸 Portrait", "💭 Emotions", "🧠 Mind", "🤝 Social side", "💪 Strengths & blind spot", "🌱 Growth tip"],
  fa: ["🌸 پرتره شخصیت", "💭 دنیای احساسات", "🧠 سبک تفکر", "🤝 روابط اجتماعی", "💪 نقاط قوت و ضعف", "🌱 توصیهٔ رشد"],
  ru: ["🌸 Портрет", "💭 Эмоции", "🧠 Склад ума", "🤝 Общение", "💪 Сильные стороны и слепые зоны", "🌱 Совет для роста"],
  zh: ["🌸 性格画像", "💭 情感世界", "🧠 思维方式", "🤝 社交风格", "💪 优势与盲点", "🌱 成长建议"],
  ja: ["🌸 性格の肖像", "💭 感情の世界", "🧠 考え方", "🤝 人付き合い", "💪 強みと盲点", "🌱 成長のヒント"],
  it: ["🌸 Ritratto", "💭 Emozioni", "🧠 Mentalità", "🤝 Lato sociale", "💪 Punti di forza e punti ciechi", "🌱 Consiglio di crescita"]
};

// اگر مدل عنوان نداد یا عنوانش نامعتبر بود، به‌جای شکست کل تحلیل از این عنوان استفاده می‌شود
const DEFAULT_TITLE = {
  en: "A Unique Flower",
  fa: "گلی یگانه",
  ru: "Уникальный цветок",
  zh: "独一无二的花",
  ja: "唯一無二の花",
  it: "Un fiore unico"
};

const LANG_RULES = {
  en: "Write in clear, natural English. Address the reader as 'you'.",
  fa: "Write in natural, fluent Persian (Farsi) using ONLY Persian script. Address the reader with the informal singular 'تو'. Never use English, Chinese, Russian or any other language.",
  ru: "Write in natural, fluent Russian using ONLY Cyrillic. Address the reader with informal 'ты'. Never use English, Chinese or any other language.",
  zh: "Write in natural, fluent Simplified Chinese. Address the reader as '你'. Never use English words or Japanese.",
  ja: "Write in natural, fluent Japanese in a friendly polite style (です・ます). Never use English words or Chinese-only phrasing.",
  it: "Write in natural, fluent Italian. Address the reader with informal 'tu'. Never use English."
};

// بودجهٔ طول «متن اصلی تحلیل» (کاراکتر). کپشن تلگرام ۱۰۲۴ است و سلام/عنوان هم جا می‌خواهند.
// مدل آزاد است بسته به غنی‌بودن پاسخ‌ها بین min و max بنویسد؛ پس طول‌ها متغیر است.
// چینی و ژاپنی فشرده‌ترند.
const BUDGET = {
  default: { min: 480, max: 840 },
  zh: { min: 300, max: 620 },
  ja: { min: 340, max: 700 }
};
const budgetFor = (lang) => BUDGET[lang] || BUDGET.default;

// ایموجی ابتدای هر پاراگراف را «کد» می‌گذارد (نه مدل)
const PARA_EMOJI = ["🌿", "💭", "🧠", "💪", "🌱"];

// ---------- بررسی زبان خروجی ----------
const SCRIPT_RE = {
  arabic: /[\u0600-\u06FF\u0750-\u077F]/,
  cyrillic: /[\u0400-\u04FF]/,
  cjk: /[\u4E00-\u9FFF]/,
  kana: /[\u3040-\u30FF]/,
  hangul: /[\uAC00-\uD7AF]/,
  thai: /[\u0E00-\u0E7F]/,
  hebrew: /[\u0590-\u05FF]/,
  devanagari: /[\u0900-\u097F]/
};
const ALLOWED = {
  en: [], it: [], fa: ["arabic"], ru: ["cyrillic"], zh: ["cjk"], ja: ["cjk", "kana"]
};

// اگر حتی یک حرف از خط ناخواسته (مثلاً چینی لابه‌لای فارسی) باشد، رد می‌شود.
function hasForeignScript(text, lang) {
  const ok = new Set(ALLOWED[lang] || []);
  return Object.entries(SCRIPT_RE).some(([name, re]) => !ok.has(name) && re.test(text));
}

const EN_WORDS = /\b(the|and|you|your|with|that|are|this|for|when|but)\b/gi;
const IT_WORDS = /\b(che|di|il|la|non|per|con|sei|hai|una|sono|ma|le|gli)\b/gi;

function latinLangOk(text, lang) {
  const en = (text.match(EN_WORDS) || []).length;
  const it = (text.match(IT_WORDS) || []).length;
  return lang === "en" ? en >= it : it > en;
}

function languageOk(text, lang) {
  if (hasForeignScript(text, lang)) return false;
  if (lang === "en" || lang === "it") return latinLangOk(text, lang);
  return inLanguage(text, lang);
}


// ---------- پاکسازی خروجی فارسی ----------
// مدل گاهی ي/ك عربی، ة، یا کلمه‌های لاتین (مثل Big Five یا اسم کاربر) وسط متن فارسی می‌گذارد.
// اعتبارسنج سخت‌گیر این‌ها را رد می‌کرد و هر دو تلاش شکست می‌خورد؛ پس قبل از اعتبارسنجی اصلاحشان می‌کنیم.
function sanitizeFa(text) {
  if (typeof text !== "string") return text;
  return normalizeFa(text)
    .replace(/ة/g, "ه")
    .replace(/ٱ/g, "ا")
    // حذف هر حرفی از خط‌های غیرمجاز (چینی، ژاپنی، کره‌ای، سیریلیک، تایلندی، ...) که مدل گاهی وسط فارسی می‌گذارد
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Thai}\p{Script=Hebrew}\p{Script=Devanagari}\p{Script=Greek}]+/gu, " ")
    // حذف کلمه‌های لاتین (و پرانتز دورشان)
    .replace(/\(?\s*[A-Za-z][A-Za-z0-9'’_.\-]*(?:\s+[A-Za-z][A-Za-z0-9'’_.\-]*)*\s*\)?/g, " ")
    .replace(/\(\s*\)|（\s*）/g, " ")
    .replace(/\s+([،؛؟.!:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// ---------- کمکی‌ها ----------
const tidy = (s) =>
  s.replace(/\*\*/g, "").replace(/^#+\s*/gm, "").replace(/^[\s\-•·*]+/, "")
    .replace(/\s*\n+\s*/g, " ").replace(/\s{2,}/g, " ").trim();

// خروجی مدل: خطوط S1..S6 و FLOWER
function parseOutput(text) {
  const re = /(?:^|\n)[ \t>*#_-]*(TITLE|عنوان|P[1-5]|FLOWER)[ \t*_]*[:：][ \t*_]*/gi;
  const marks = [];
  let m;
  while ((m = re.exec(text))) {
    marks.push({ key: m[1] === "عنوان" ? "TITLE" : m[1].toUpperCase(), start: m.index, valueStart: m.index + m[0].length });
  }
  const out = {};
  marks.forEach((mk, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].start : text.length;
    if (!(mk.key in out)) out[mk.key] = tidy(text.slice(mk.valueStart, end));
  });
  return out;
}

// کوتاه‌کردن تمیز: ترجیحاً سر جمله، وگرنه سر کلمه
function trimTo(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const sentence = Math.max(...[".", "!", "?", "。", "！", "？", "؟", "…"].map((c) => cut.lastIndexOf(c)));
  if (sentence >= max * 0.5) return cut.slice(0, sentence + 1).trim();
  const space = cut.lastIndexOf(" ");
  const base = space >= max * 0.6 ? cut.slice(0, space) : cut.slice(0, max - 1);
  return base.replace(/[\s,،;:、，-]+$/, "") + "…";
}

const escapeHtml = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// طول قابل‌نمایش یک متن HTML (تگ‌ها شمرده نمی‌شوند، &amp; یک کاراکتر است)
const visibleLen = (html) =>
  html.replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt);/g, "x").length;

/**
 * کپشن نهایی تصویر را می‌سازد و تضمین می‌کند از حد تلگرام (۱۰۲۴) بیشتر نشود.
 * @param {{headerHtml:string, sections:{title:string,text:string}[], maxLen?:number}} p
 * @returns {{html:string, plain:string}}
 */
export function buildCaption({ headerHtml, headline = "", sections, maxLen = 1000 }) {
  const texts = sections.map((s) => s.text);
  const head = headline ? `${headerHtml}\n\n<b>${escapeHtml(headline)}</b>` : headerHtml;
  const render = () =>
    head + "\n\n" +
    sections
      .map((s, i) => (s.title ? `<b>${escapeHtml(s.title)}</b>\n` : "") + escapeHtml(texts[i]))
      .join("\n\n");

  let guard = 200;
  while (visibleLen(render()) > maxLen && guard-- > 0) {
    let li = 0;
    for (let i = 1; i < texts.length; i++) if (texts[i].length > texts[li].length) li = i;
    if (texts[li].length <= 20) break;
    const over = visibleLen(render()) - maxLen;
    texts[li] = trimTo(texts[li], Math.max(20, texts[li].length - Math.max(8, Math.ceil(over / 2))));
  }

  let html = render();
  if (visibleLen(html) > maxLen) html = html.slice(0, html.length - (visibleLen(html) - maxLen) - 1) + "…";
  const plain = html.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return { html, plain };
}

function buildPrompt(name, lang, qa) {
  const { min, max } = budgetFor(lang);
  const system = `You are a warm, perceptive, experienced personality psychologist (Big Five, temperament, attachment and coping styles).
You receive a person's answers to a 20-question personality quiz and write a deep, personal, professional reading of who they are, the way a skilled psychologist would explain a client's personality in a first session.

LANGUAGE: ${LANG_RULES[lang] || LANG_RULES.en}
EVERY word of the reading must be in that language.

STYLE:
- Speak directly to the person ("you"), warm, confident, insightful. Flowing, connected sentences, NOT bullet points, NOT telegraphic one-liners, NOT generic horoscope phrases.
- Find PATTERNS across ALL their answers and name the inner logic behind them (what they seek, what they avoid, how their traits pull against each other). Mention concrete tendencies you really see in their choices. Never invent facts.
- Be honest and balanced: real strengths, one real blind spot, framed kindly. No option is "wrong". No clinical, medical or diagnostic claims.
- NEVER write the person\'s name or username in the reading; just address them as "you".
- Make it feel written for THIS person; two different people must never get the same text.

LENGTH: the total length of P1 to P5 together must be between ${min} and ${max} characters. Choose the length by how rich and layered the answers are: a very consistent profile needs less, a complex or contradictory one deserves more. Never exceed ${max} characters in total.

OUTPUT FORMAT (use exactly these labels, one per line, nothing else, no markdown, no emojis, no bold):
TITLE: a short evocative personality title of 2 to 5 words (like an archetype)
P1: 2-3 sentences: the overall portrait and core temperament, with a hook that makes the person feel seen
P2: 2-3 sentences: emotional world and how they handle stress, with a specific observation from their answers
P3: 2-3 sentences: how they think, decide and connect with other people
P4: 2-3 sentences: a real strength and one honest blind spot
P5: 2-3 sentences: one concrete, kind growth suggestion and a warm closing thought
FLOWER: an ENGLISH image prompt (max 300 characters) describing ONE real, natural flower that fits this personality. It MUST name a real flower species (for example rose, lotus, orchid, peony, tulip, lily, daisy, sunflower, lavender, jasmine, cherry blossom, iris, dahlia) and describe its petals, color, leaves/stem, soft natural lighting and a simple natural background. The subject must be a botanical flower or plant ONLY: NO abstract art, NO geometric shapes, NO crystals, NO gems, NO origami, NO objects, NO animals, NO people, NO text, no names.`;

  const lines = qa.map((x, i) => `${i + 1}. Q: ${x.question}\n   Chosen: ${x.answer}`).join("\n");
  return { system, user: `Person: ${name}\n\nQuiz answers:\n${lines}` };
}

function validate(parsed, lang) {
  const minPara = lang === "zh" || lang === "ja" ? 15 : 40;
  const { min } = budgetFor(lang);

  let title = (parsed.TITLE || "").replace(/^["«»“”]+|["«»“”]+$/g, "").trim();
  if (title.length < 2 || title.length > 60) title = DEFAULT_TITLE[lang] || DEFAULT_TITLE.en;

  const texts = [];
  for (let i = 1; i <= 5; i++) {
    const t = parsed[`P${i}`];
    if (!t || t.length < minPara) throw new Error(`Paragraph P${i} missing or too short`);
    texts.push(t);
  }
  const total = texts.join("").length;
  if (total < min * 0.6) throw new Error(`Reading too short (${total})`);

  if (!languageOk([title, ...texts].join(" "), lang)) {
    throw new Error("Wrong language / foreign script in output");
  }
  return { title, texts };
}

async function runAttempt(provider, system, user, lang, timeoutMs) {
  let raw = "";
  try {
    const base = MAX_TOKENS[lang] || MAX_TOKENS.default;
    raw = await provider.run(system, user, {
      maxTokens: provider.kind === "gemini" ? base * 3 : base,
      temperature: 0.7,
      timeoutMs
    });
    if (!raw.trim()) throw new Error("Empty response");

    const parsed = parseOutput(raw);
    if (lang === "fa") {
      for (const k of ["TITLE", "P1", "P2", "P3", "P4", "P5"]) {
        if (parsed[k]) parsed[k] = sanitizeFa(parsed[k]);
      }
    }
    const { title, texts } = validate(parsed, lang);

    // پرامپت گل باید انگلیسی و ASCII باشد؛ وگرنه پیش‌فرض
    let flower = (parsed.FLOWER || "").slice(0, 350).trim();
    const FLORAL_WORD = /flower|bloom|blossom|petal|rose|lotus|orchid|peony|tulip|lily|lilies|daisy|sunflower|lavender|jasmine|iris|dahlia|poppy|magnolia|hibiscus|violet|camellia|daffodil|anemone|lilac|chrysanthemum|marigold|carnation|hydrangea|wisteria|plant|botanic/i;
    const BAD_WORD = /abstract|geometric|crystal|gem\b|diamond|origami|polygon|low[- ]poly|pyramid|shape/i;
    if (
      flower.length < 15 ||
      /[^\x00-\x7F]/.test(flower.replace(/[\u2018-\u201D\u2013\u2014]/g, "-")) ||
      !FLORAL_WORD.test(flower) ||
      BAD_WORD.test(flower)
    ) {
      flower = "a single blooming pink peony with soft layered petals, green leaves and stem, gentle natural light, soft blurred garden background";
    }

    const headline = `✨ ${title}`;
    const sections = texts.map((text, i) => ({ title: "", text: `${PARA_EMOJI[i]} ${text}` }));
    const analysisText = [headline, ...sections.map((s) => s.text)].join("\n\n");
    return { analysisText, headline, sections, flowerDescription: flower };
  } catch (err) {
    console.error(`Personality attempt failed (${provider.label}):`, err?.message || err);
    if (raw) console.error("Raw output (first 400 chars):", raw.slice(0, 400));
    throw err;
  }
}

/**
 * @param {Array<{question:string, answer:string}>} qa
 * @param {string} name
 * @param {"en"|"fa"|"ru"|"zh"|"ja"|"it"} lang
 * @param {object} envOrAI  env کامل Worker (شامل AI و GEMINI_API_KEY) یا فقط env.AI
 */
export async function analyzePersonality(qa, name, lang, envOrAI) {
  const { system, user } = buildPrompt(name, lang, qa);
  const providers = getProviders(envOrAI);
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  console.log(`Personality providers: ${providers.map((p) => p.label).join(", ") || "none"}`);

  try {
    return await raceProviders(
      providers,
      (p, remaining) => runAttempt(p, system, user, lang, Math.min(ATTEMPT_MS[p.kind] || 15000, remaining)),
      { deadline, hedgeMs: HEDGE_MS }
    );
  } catch (err) {
    console.error("All personality attempts failed:", err?.message || err);
    return { analysisText: null, headline: "", sections: null, flowerDescription: "" };
  }
}
