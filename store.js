// ذخیره‌سازی ماندگار وضعیت‌ها (زبان، کوییز جاری، بازخورد)
// Cloudflare Workers بین درخواست‌ها حافظهٔ ثابت ندارد؛ پس باید در KV ذخیره شود.
// اگر binding با نام STATE تنظیم نشده باشد، فقط برای تست محلی از حافظه استفاده می‌شود.
const mem = new Map();

export async function getJSON(env, key) {
  try {
    if (env.STATE) {
      const v = await env.STATE.get(key);
      return v ? JSON.parse(v) : null;
    }
  } catch (err) {
    console.error("KV get failed:", err?.message || err);
  }
  return mem.has(key) ? JSON.parse(mem.get(key)) : null;
}

export async function putJSON(env, key, value, ttl = 3600) {
  const str = JSON.stringify(value);
  try {
    if (env.STATE) {
      await env.STATE.put(key, str, { expirationTtl: Math.max(60, ttl) });
      return;
    }
  } catch (err) {
    console.error("KV put failed:", err?.message || err);
  }
  mem.set(key, str);
}

export async function delKey(env, key) {
  try {
    if (env.STATE) await env.STATE.delete(key);
  } catch (err) {
    console.error("KV delete failed:", err?.message || err);
  }
  mem.delete(key);
}

const YEAR = 60 * 60 * 24 * 365;
export const getLang = async (env, id) => (await getJSON(env, `lang:${id}`))?.code || null;
export const setLang = (env, id, code) => putJSON(env, `lang:${id}`, { code }, YEAR);
export const getState = (env, id) => getJSON(env, `quiz:${id}`);
export const setState = (env, id, st) => putJSON(env, `quiz:${id}`, st, 60 * 60);
export const delState = (env, id) => delKey(env, `quiz:${id}`);
export const getFeedback = (env, id) => getJSON(env, `fb:${id}`);
export const setFeedback = (env, id, fb) => putJSON(env, `fb:${id}`, fb, 60 * 60 * 24);

// محدودیت «روزی یک بار»: شناسهٔ کاربر (User ID) همراه زمان استفاده ذخیره می‌شود.
// کلید بعد از ۲۴ ساعت خودکار از KV پاک می‌شود.
export const DAY_MS = 24 * 60 * 60 * 1000;
export const getUsage = (env, uid) => getJSON(env, `used:${uid}`);
export const markUsed = (env, uid) => putJSON(env, `used:${uid}`, { at: Date.now() }, Math.ceil(DAY_MS / 1000) + 300);
export const clearUsed = (env, uid) => delKey(env, `used:${uid}`);

// ---------- فهرست کاربران (برای ارسال پیام همگانی) ----------
// برخلاف کلیدهای بالا، این کلیدها «انقضا» ندارند و همیشه می‌مانند.
export const USER_PREFIX = "user:";

// هر کاربر فقط یک بار ذخیره می‌شود (اول چک می‌کنیم تا تعداد نوشتن در KV کم بماند)
export async function registerUser(env, from) {
  if (!env.STATE || !from?.id) return;
  const key = `${USER_PREFIX}${from.id}`;
  try {
    if (await env.STATE.get(key)) return;
    await env.STATE.put(
      key,
      JSON.stringify({ u: from.username || null, n: from.first_name || null, at: Date.now() })
    );
  } catch (err) {
    console.error("registerUser failed:", err?.message || err);
  }
}

export async function removeUser(env, id) {
  try {
    if (env.STATE) await env.STATE.delete(`${USER_PREFIX}${id}`);
  } catch (err) {
    console.error("removeUser failed:", err?.message || err);
  }
}

export async function hasKey(env, key) {
  try {
    return env.STATE ? !!(await env.STATE.get(key)) : false;
  } catch {
    return false;
  }
}

// یک صفحه از کلیدهای KV با پیشوند مشخص؛ نام‌ها بدون پیشوند برگردانده می‌شوند
export async function listKeys(env, prefix, cursor = null, limit = 200) {
  if (!env.STATE) return { names: [], cursor: null, complete: true };
  const r = await env.STATE.list({ prefix, limit, ...(cursor ? { cursor } : {}) });
  return {
    names: r.keys.map((k) => k.name.slice(prefix.length)),
    cursor: r.list_complete ? null : r.cursor,
    complete: !!r.list_complete
  };
}

export async function countUsers(env, maxPages = 20) {
  let total = 0;
  let cursor = null;
  for (let i = 0; i < maxPages; i++) {
    const page = await listKeys(env, USER_PREFIX, cursor, 1000);
    total += page.names.length;
    if (page.complete) break;
    cursor = page.cursor;
  }
  return total;
}
