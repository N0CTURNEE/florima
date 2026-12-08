// لایهٔ مشترک LLM
// ترتیب: Gemini (lite → 3.8 → 3.1-lite) ← Cloudflare Workers AI (70B) ← Workers AI (8B)
// فراخواننده‌ها از raceProviders استفاده می‌کنند: اولین ارائه‌دهنده فوراً شروع می‌کند و اگر کند بود/خطا داد، بعدی همزمان وارد می‌شود.
// وقتی سهمیهٔ رایگان Cloudflare تمام شود (خطای 4006 / daily free allocation)، چند دقیقه کنار گذاشته می‌شود
// و مستقیم سراغ Gemini می‌رود.
//
// کلید Gemini هرگز در کد نوشته نمی‌شود؛ با این دستور ثبت می‌شود:
//   npx wrangler secret put GEMINI_API_KEY
// (اختیاری) مدل را می‌شود با Secret/Var به نام GEMINI_MODEL عوض کرد (چند مدل با کاما هم می‌شود).

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

// مدل‌های فعلی (طبق صفحهٔ deprecations گوگل، ۲۲ اکتبر ۲۰۲۶) که در پلن رایگان هم هستند.
// gemini-3.5-flash دیگر فقط یک alias است که خودکار به 3.6 می‌رود؛ پس مستقیم از مدل‌های جدید استفاده می‌کنیم.
// اول مدل سریع (lite)، بعد مدل قوی‌تر: 3.8-flash زیر فشار تقاضا کند است و 503 می‌دهد.
const GEMINI_DEFAULT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.1-flash-lite"];

export const CF_MODELS = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/meta/llama-3.1-8b-instruct-fast"
];

const CF_QUOTA_RE = /4006|daily free allocation|neurons|quota|rate.?limit|too many requests|\b429\b|capacity/i;

// وضعیت موقتی (در حافظهٔ همین isolate): کلید → زمان پایان مسدودی
const blocked = new Map();
const isBlocked = (k) => (blocked.get(k) || 0) > Date.now();
const block = (k, ms) => blocked.set(k, Date.now() + ms);

export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`AI timeout after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}


/**
 * «مسابقهٔ تأخیری»: ارائه‌دهندهٔ اول فوراً شروع می‌کند. اگر تا hedgeMs جواب نداد (یا خطا داد)،
 * ارائه‌دهندهٔ بعدی هم همزمان شروع می‌شود. اولین نتیجهٔ معتبر برنده است.
 * attempt(provider, remainingMs) باید نتیجهٔ «اعتبارسنجی‌شده» برگرداند یا throw کند.
 * برخلاف حالت پشت‌سرهم، یک ارائه‌دهندهٔ کند هیچ‌وقت کل زمان را نمی‌خورد.
 */
export function raceProviders(providers, attempt, { deadline, hedgeMs = 7000, minMs = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const errors = [];
    let next = 0;
    let running = 0;
    let done = false;
    let hedgeTimer = null;
    let guardTimer = null;

    const finish = (fn, v) => {
      if (done) return;
      done = true;
      clearTimeout(hedgeTimer);
      clearTimeout(guardTimer);
      fn(v);
    };
    const failAll = () => finish(reject, new Error(errors.join(" | ") || "no AI provider available"));
    const checkDone = () => {
      if (!done && running === 0 && next >= providers.length) failAll();
    };

    const launch = () => {
      if (done) return;
      clearTimeout(hedgeTimer);
      while (next < providers.length) {
        const p = providers[next++];
        if (p.usable && !p.usable()) {
          errors.push(`${p.label}: skipped (temporarily unavailable)`);
          continue;
        }
        const remaining = deadline - Date.now();
        if (remaining < minMs) {
          errors.push(`${p.label}: no time left`);
          continue;
        }
        running++;
        Promise.resolve()
          .then(() => attempt(p, remaining))
          .then(
            (r) => finish(resolve, r),
            (e) => {
              errors.push(`${p.label}: ${e?.message || e}`);
              running--;
              launch(); // خطا → فوراً بعدی
            }
          );
        hedgeTimer = setTimeout(launch, hedgeMs); // کند بود → بعدی همزمان
        return;
      }
      checkDone();
    };

    guardTimer = setTimeout(() => {
      errors.push("deadline reached");
      failAll();
    }, Math.max(0, deadline - Date.now()));

    launch();
  });
}

function extractCfText(result) {
  if (!result) return "";
  if (typeof result === "string") return result;
  if (typeof result.response === "string") return result.response;
  const c = result.choices?.[0]?.message?.content;
  return typeof c === "string" ? c : "";
}

// هم env کامل (با AI و GEMINI_API_KEY) را قبول می‌کند، هم فقط binding قدیمی env.AI را
function resolveEnv(envOrAI) {
  if (!envOrAI) return { AI: null, geminiKey: null, geminiModels: GEMINI_DEFAULT_MODELS };
  if (typeof envOrAI.run === "function") {
    return { AI: envOrAI, geminiKey: null, geminiModels: GEMINI_DEFAULT_MODELS };
  }
  const custom = String(envOrAI.GEMINI_MODEL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const models = [...new Set([...custom, ...GEMINI_DEFAULT_MODELS])];
  return {
    AI: envOrAI.AI || null,
    geminiKey: envOrAI.GEMINI_API_KEY || null,
    geminiModels: models
  };
}

function thinkingFor(model) {
  if (/^gemini-2\.5/.test(model)) return { thinkingBudget: 0 };
  // 3.8 Flash سطح "minimal" را قبول نمی‌کند (خطای 400)؛ کمترین سطح مجازش "low" است.
  if (/^gemini-3\.8/.test(model)) return { thinkingLevel: "low" };
  if (/^gemini-3/.test(model)) return { thinkingLevel: "minimal" };
  return null;
}

// متن خطا را تک‌خطی می‌کند؛ wrangler tail فقط خط اول پیام را نشان می‌دهد
// و بدنهٔ JSON گوگل چندخطی است، برای همین دلیل واقعی قبلاً دیده نمی‌شد.
const oneLine = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 500);

async function callGemini({ key, model, system, user, maxTokens, temperature, json, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const attempt = async (withThinking) => {
    const generationConfig = { temperature, maxOutputTokens: maxTokens };
    if (json) generationConfig.responseMimeType = "application/json";
    const th = withThinking ? thinkingFor(model) : null;
    if (th) generationConfig.thinkingConfig = th;

    const res = await fetch(`${GEMINI_BASE}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig
      }),
      signal: controller.signal
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const err = new Error(`Gemini HTTP ${res.status}: ${oneLine(body)}`);
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return res.json();
  };

  try {
    let data;
    try {
      data = await attempt(true);
    } catch (err) {
      // اگر تنظیم thinking برای این مدل پذیرفته نشد، یک بار بدون آن امتحان می‌کنیم
      if (err.status === 400 && thinkingFor(model) && !/location|api key/i.test(err.body || "")) data = await attempt(false);
      else throw err;
    }

    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.filter((p) => !p?.thought).map((p) => p?.text || "").join("")
      : "";
    if (!text.trim()) {
      const why = data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || "unknown";
      throw new Error(`Gemini empty response (${why})`);
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * فهرست ترتیب‌دار ارائه‌دهنده‌ها.
 * هر آیتم: { label, kind: "gemini"|"cf", tier: 1|2|3, usable(), run(system, user, opts) -> متن }
 *   tier 1 = Workers AI 70B، tier 2 = Gemini (یک یا چند مدل)، tier 3 = Workers AI 8B
 * فراخواننده‌ها به‌ترتیب امتحان می‌کنند (نه همزمان) تا سهمیه الکی خرج نشود.
 */
export function getProviders(envOrAI) {
  const { AI, geminiKey, geminiModels } = resolveEnv(envOrAI);
  const hasGemini = !!geminiKey;

  const cf = [];
  if (AI) {
    CF_MODELS.forEach((model, i) => {
      cf.push({
        label: model,
        kind: "cf",
        tier: i === 0 ? 1 : 3,
        // اگر Gemini هست و سهمیهٔ CF تمام شده، CF را رد می‌کنیم؛ اگر Gemini نیست، همچنان امتحان می‌کنیم
        usable: () => !(hasGemini && isBlocked("cf")),
        run: async (system, user, o = {}) => {
          try {
            return extractCfText(
              await withTimeout(
                AI.run(model, {
                  messages: [
                    { role: "system", content: system },
                    { role: "user", content: user }
                  ],
                  max_tokens: o.maxTokens ?? 1000,
                  temperature: o.temperature ?? 0.7
                }),
                o.timeoutMs ?? 15000
              )
            );
          } catch (err) {
            if (CF_QUOTA_RE.test(String(err?.message || err))) {
              console.error("Workers AI quota/rate limit hit -> switching to Gemini for 15 min");
              block("cf", 15 * 60 * 1000);
            }
            throw err;
          }
        }
      });
    });
  }

  const gem = [];
  if (hasGemini) {
    for (const model of geminiModels) {
      gem.push({
        label: `gemini:${model}`,
        kind: "gemini",
        tier: 2,
        usable: () => !isBlocked(`gemini:${model}`),
        run: async (system, user, o = {}) => {
          try {
            return await callGemini({
              key: geminiKey,
              model,
              system,
              user,
              maxTokens: o.maxTokens ?? 1000,
              temperature: o.temperature ?? 0.7,
              json: !!o.json,
              timeoutMs: o.timeoutMs ?? 15000
            });
          } catch (err) {
            if (err.status === 404) block(`gemini:${model}`, 6 * 60 * 60 * 1000); // مدل دیگر وجود ندارد
            else if (err.status === 503) block(`gemini:${model}`, 30 * 1000); // مدل موقتاً شلوغ است
            else if (err.status === 429) block(`gemini:${model}`, /PerDay|per day|daily/i.test(err.body || "") ? 30 * 60 * 1000 : 60 * 1000); // محدودیت نرخ/سهمیه
            else if (err.status === 400 && /location is not supported/i.test(err.body || "")) {
              // Worker در یک دیتاسنتر/منطقهٔ غیرمجاز برای Gemini اجرا شده؛ راه‌حل: [placement] در wrangler.toml
              console.error("GEMINI LOCATION BLOCKED: the Worker runs in an unsupported region. Set [placement] region in wrangler.toml");
              block(`gemini:${model}`, 5 * 60 * 1000);
            } else if (err.status === 400 || err.status === 403) block(`gemini:${model}`, 2 * 60 * 1000); // کلید/دسترسی نامعتبر
            throw err;
          }
        }
      });
    }
  }

  const cf1 = cf.filter((p) => p.tier === 1);
  const cf3 = cf.filter((p) => p.tier === 3);
  // Gemini اول (سریع‌تر و سهمیهٔ بیشتر)؛ Workers AI فقط پشتیبان (سهمیهٔ روزانهٔ آن خیلی کم است)
  return [...gem, ...cf1, ...cf3];
}
