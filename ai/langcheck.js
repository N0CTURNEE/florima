// اعتبارسنج سخت‌گیرانهٔ زبان: هر حرفی که خارج از خط مجاز آن زبان باشد، یعنی رد.
// (قبلاً فقط «بیش از ۶۰٪ حروف» چک می‌شد و چند کلمهٔ چینی/روسی/انگلیسی رد می‌شد.)

const SCRIPT_TESTS = {
  latin: /\p{Script=Latin}/u,
  arabic: /\p{Script=Arabic}/u,
  cyrillic: /\p{Script=Cyrillic}/u,
  han: /\p{Script=Han}/u,
  hiragana: /\p{Script=Hiragana}/u,
  katakana: /\p{Script=Katakana}/u
};

const ALLOWED_SCRIPTS = {
  en: ["latin"],
  it: ["latin"],
  fa: ["arabic"],
  ru: ["cyrillic"],
  zh: ["han"],
  ja: ["han", "hiragana", "katakana"]
};

// ー (کشیدهٔ کاتاکانا) از نظر یونیکد «Common» است، ولی در ژاپنی مجاز است
const EXTRA_ALLOWED = { ja: /[\u30FC\u3005]/u, fa: /[\u0640]/u };

// حروف عربی که در فارسی استاندارد نیستند (خروجی مدل گاهی از آن‌ها استفاده می‌کند)
const FA_NON_PERSIAN = /[يكۀةىٱ]/;

/** فقط حروف (نه علائم و ایموجی) را بررسی می‌کند؛ حتی یک حرف خارجی = false */
export function onlyLanguageScript(text, lang) {
  const allowed = ALLOWED_SCRIPTS[lang];
  if (!allowed) return true;
  const extra = EXTRA_ALLOWED[lang];

  for (const ch of text) {
    if (!/\p{L}/u.test(ch)) continue; // اعداد، علائم، ایموجی، فاصله: مجاز
    if (extra && extra.test(ch)) continue;
    if (!allowed.some((s) => SCRIPT_TESTS[s].test(ch))) return false;
  }
  return true;
}

/** ی/ک عربی را به فارسی استاندارد تبدیل می‌کند */
export function normalizeFa(text) {
  return text
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ى/g, "ی")
    .replace(/ۀ/g, "هٔ");
}

// برای زبان‌های لاتین (en / it) که خط به‌تنهایی کافی نیست: شمارش کلمات رایج.
// کلمه‌های مشترک بین دو زبان (in, a, no, me, ...) عمداً در لیست‌ها نیستند
// تا متن کوتاه ایتالیایی مثل «In viaggio 🌍» به‌اشتباه رد نشود.
const EN_WORDS = /\b(the|and|you|your|with|that|are|this|for|when|but|what|how|do|is|to|of|my|it|on|at|an|be|have|or|if|from|about|into|your|i'm|i)\b/gi;
const IT_WORDS = /\b(che|di|il|la|non|per|con|sei|hai|una|un|sono|ma|le|gli|come|cosa|ti|del|della|dei|delle|nel|nella|mi|si|lo|al|alla|più|poi|quando|se|tra|fra|tutto|tutti|ogni|ho|ha|fai|fare|vuoi|preferisci|essere|e|è|o)\b/giu;
const IT_ACCENTS = /[àèéìòù]/giu;

export function latinLanguageOk(text, lang) {
  const en = (text.match(EN_WORDS) || []).length;
  const it = (text.match(IT_WORDS) || []).length + (text.match(IT_ACCENTS) || []).length;
  if (en === 0 && it === 0) return true; // متن خیلی کوتاه؛ تصمیم‌گیری نمی‌شود
  // فقط وقتی رد می‌شود که زبان مقابل «واضحاً» غالب باشد (تساوی = قبول)
  return lang === "en" ? en >= it : it >= en;
}

/** بررسی کامل یک متن: خط مجاز + (برای en/it) تشخیص زبان لاتین */
export function isCleanLanguage(text, lang) {
  if (!text) return false;
  if (!onlyLanguageScript(text, lang)) return false;
  if (lang === "fa") {
    if (FA_NON_PERSIAN.test(text)) return false;
    // حداقل چند حرف فارسی واقعاً باید باشد
    return /\p{Script=Arabic}/u.test(text);
  }
  if (lang === "en" || lang === "it") return latinLanguageOk(text, lang);
  return /\p{L}/u.test(text);
}
