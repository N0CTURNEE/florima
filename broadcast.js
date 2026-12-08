// ارسال پیام همگانی (فقط ادمین)
//
// جریان کار:
//   /broadcast  ->  ادمین پیام را می‌فرستد  ->  (اختیاری) نام دکمه  ->  لینک دکمه
//   ->  پیش‌نمایش  ->  «✅ ارسال» یا «❌ منصرف شدم»
//
// پیام با copyMessage فرستاده می‌شود؛ پس متن، عکس، ویدیو، فایل و قالب‌بندی دقیقاً همان‌طور که
// ادمین فرستاده به کاربران می‌رسد.
//
// محدودیت Cloudflare: هر اجرا تعداد درخواست بیرونی (Telegram + KV) محدود دارد؛ پس ارسال
// به‌صورت دسته‌ای انجام می‌شود: دستهٔ اول بلافاصله بعد از تأیید، بقیه را Cron هر دقیقه ادامه می‌دهد.
// روی پلن پولی می‌توانید در wrangler.toml مقدار BROADCAST_BUDGET را بالا ببرید.

import {
  getJSON,
  putJSON,
  delKey,
  listKeys,
  hasKey,
  registerUser,
  removeUser,
  countUsers
} from "./store.js";

const WEEK = 7 * 24 * 60 * 60;
const JOB_KEY = "bc:job";
const adminKey = (id) => `admin:${id}`;

// ترتیب ارسال: اول کاربران ثبت‌شده؛ بعد کاربران قدیمیِ قبل از این بروزرسانی (که فقط کلید lang/used دارند)
const PREFIXES = ["user:", "lang:", "used:"];

const CANCEL_BTN = { text: "❌ منصرف شدم", callback_data: "bc_cancel" };
const cancelKb = { inline_keyboard: [[CANCEL_BTN]] };

async function tg(env, method, body) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    return (await res.json()) || { ok: false, error_code: 0 };
  } catch (err) {
    return { ok: false, error_code: 0, description: String(err?.message || err) };
  }
}

const say = (env, chatId, text, markup) =>
  tg(env, "sendMessage", { chat_id: chatId, text, ...(markup ? { reply_markup: markup } : {}) });

const edit = (env, chatId, messageId, text, markup) =>
  tg(env, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    ...(markup ? { reply_markup: markup } : {})
  });

const toast = (env, id, text, alert = false) =>
  tg(env, "answerCallbackQuery", { callback_query_id: id, text, show_alert: alert });

// ---------- ابزارها ----------
function normalizeUrl(raw) {
  let s = String(raw || "").trim();
  if (!s || /\s/.test(s)) return null;
  if (/^@\w{4,}$/.test(s)) s = "https://t.me/" + s.slice(1);
  else if (/^(t\.me|telegram\.me)\//i.test(s)) s = "https://" + s;
  else if (!/^(https?|tg):\/\//i.test(s)) {
    if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(s)) s = "https://" + s;
    else return null;
  }
  try {
    const u = new URL(s);
    if (!["http:", "https:", "tg:"].includes(u.protocol)) return null;
    if (u.protocol !== "tg:" && !u.hostname.includes(".")) return null;
    return s;
  } catch {
    return null;
  }
}

const buildMarkup = (st) =>
  st.btnText && st.btnUrl ? { inline_keyboard: [[{ text: st.btnText, url: st.btnUrl }]] } : null;

// ---------- مراحل گفتگو با ادمین ----------
async function startFlow(env, chatId, uid) {
  await putJSON(env, adminKey(uid), { step: "msg" }, 3600);
  await say(
    env,
    chatId,
    "📢 ارسال پیام همگانی\n\nپیامی را که می‌خواهی برای همهٔ کاربران ارسال شود همین‌جا بفرست.\n(متن، عکس، ویدیو یا فایل؛ قالب‌بندی‌اش هم حفظ می‌شود.)",
    cancelKb
  );
}

async function askMenu(env, chatId) {
  await say(env, chatId, "✅ پیام دریافت شد.\n\nمی‌خواهی برای این پیام یک دکمهٔ لینک‌دار هم بسازی؟", {
    inline_keyboard: [
      [{ text: "➕ افزودن دکمه", callback_data: "bc_addbtn" }],
      [{ text: "⏭ ادامه بدون دکمه", callback_data: "bc_nobtn" }, CANCEL_BTN]
    ]
  });
}

// پیش‌نمایش را برای خود ادمین می‌فرستد؛ اگر تلگرام دکمه/لینک را نپذیرد، false برمی‌گردد
async function sendPreview(env, chatId, st) {
  const markup = buildMarkup(st);
  const r = await tg(env, "copyMessage", {
    chat_id: chatId,
    from_chat_id: st.srcChat,
    message_id: st.srcMsg,
    ...(markup ? { reply_markup: markup } : {})
  });
  if (!r.ok) return { ok: false, description: r.description || "" };
  const n = await countUsers(env);
  await say(
    env,
    chatId,
    `👆 این پیش‌نمایش پیام است.\n\n👥 کاربران ثبت‌شده: ${n}\n(کاربران قدیمیِ قبل از این بروزرسانی هم هنگام ارسال به‌صورت خودکار اضافه می‌شوند.)\n\nپیام را برای تمام کاربران ارسال کنم؟`,
    {
      inline_keyboard: [
        [
          { text: "✅ ارسال", callback_data: "bc_send" },
          CANCEL_BTN
        ]
      ]
    }
  );
  return { ok: true };
}

// ---------- ورودی اصلی: اگر true برگردد یعنی آپدیت پردازش شد ----------
export async function handleAdmin(body, env, ctx) {
  const cb = body.callback_query;
  const msg = body.message;
  const uid = (cb?.from || msg?.from)?.id;
  const chatId = cb?.message?.chat?.id ?? msg?.chat?.id;
  if (!uid || !chatId) return false;

  // ----- دکمه‌ها -----
  if (cb) {
    if (!cb.data?.startsWith("bc_")) return false;
    const mid = cb.message.message_id;
    const st = await getJSON(env, adminKey(uid));

    if (cb.data === "bc_cancel") {
      await delKey(env, adminKey(uid));
      await toast(env, cb.id, "لغو شد");
      await edit(env, chatId, mid, "❌ ارسال پیام همگانی لغو شد.");
      return true;
    }

    if (!st) {
      await toast(env, cb.id, "این مرحله منقضی شده؛ دوباره /broadcast را بزن.", true);
      return true;
    }

    if (cb.data === "bc_addbtn" && st.step === "menu") {
      st.step = "btn_text";
      await putJSON(env, adminKey(uid), st, 3600);
      await toast(env, cb.id, "✏️");
      await edit(env, chatId, mid, "✏️ نام دکمه را بفرست.\n(مثلاً: «ورود به کانال»)", cancelKb);
      return true;
    }

    if (cb.data === "bc_nobtn" && st.step === "menu") {
      delete st.btnText;
      delete st.btnUrl;
      await toast(env, cb.id, "✔️");
      await edit(env, chatId, mid, "⏭ بدون دکمه ادامه می‌دهیم.");
      const p = await sendPreview(env, chatId, st);
      if (!p.ok) {
        await say(env, chatId, `⚠️ ساخت پیش‌نمایش ناموفق بود: ${p.description}\n\nدوباره /broadcast را بزن.`);
        await delKey(env, adminKey(uid));
        return true;
      }
      st.step = "confirm";
      await putJSON(env, adminKey(uid), st, 3600);
      return true;
    }

    if (cb.data === "bc_send" && st.step === "confirm") {
      const old = await getJSON(env, JOB_KEY);
      if (old && !old.done) {
        await toast(env, cb.id, "یک ارسال دیگر هنوز در حال انجام است.", true);
        return true;
      }
      const job = {
        id: crypto.randomUUID(),
        adminChat: chatId,
        srcChat: st.srcChat,
        srcMsg: st.srcMsg,
        markup: buildMarkup(st),
        phase: 0,
        cursor: null,
        complete: false,
        queue: [],
        sent: 0,
        blocked: 0,
        failed: 0,
        skipped: 0,
        done: false,
        lockUntil: 0,
        retryAt: 0,
        startedAt: Date.now()
      };
      await putJSON(env, JOB_KEY, job, WEEK);
      await delKey(env, adminKey(uid));
      await toast(env, cb.id, "🚀");
      await edit(
        env,
        chatId,
        mid,
        "🚀 ارسال شروع شد.\nبعد از پایان، گزارش را همین‌جا می‌فرستم.\n(برای توقف: /stopbroadcast)"
      );
      ctx.waitUntil(runBroadcastBatch(env));
      return true;
    }

    await toast(env, cb.id, "✔️");
    return true;
  }

  // ----- پیام‌ها -----
  if (!msg) return false;
  const text = msg.text || "";

  if (/^\/stopbroadcast/i.test(text)) {
    const job = await getJSON(env, JOB_KEY);
    if (!job || job.done) {
      await say(env, chatId, "ℹ️ الان هیچ ارسال فعالی وجود ندارد.");
    } else {
      job.done = true;
      job.stopped = true;
      await putJSON(env, JOB_KEY, job, WEEK);
      await say(
        env,
        chatId,
        `⏹ ارسال متوقف شد.\n\n📨 ارسال‌شده تا اینجا: ${job.sent}\n🚫 بلاک‌کرده/غیرفعال: ${job.blocked}\n⚠️ ناموفق: ${job.failed}`
      );
    }
    return true;
  }

  if (/^\/broadcast(@\w+)?(\s|$)/i.test(text)) {
    await startFlow(env, chatId, uid);
    return true;
  }

  const st = await getJSON(env, adminKey(uid));
  if (!st) return false;

  // هر دستور دیگری وسط کار = خروج از حالت ارسال همگانی
  if (text.startsWith("/")) {
    await delKey(env, adminKey(uid));
    return false;
  }

  if (st.step === "msg") {
    st.step = "menu";
    st.srcChat = chatId;
    st.srcMsg = msg.message_id;
    await putJSON(env, adminKey(uid), st, 3600);
    await askMenu(env, chatId);
    return true;
  }

  if (st.step === "btn_text") {
    const name = text.trim();
    if (!name) {
      await say(env, chatId, "⚠️ لطفاً نام دکمه را به‌صورت متن بفرست.", cancelKb);
      return true;
    }
    if (name.length > 64) {
      await say(env, chatId, "⚠️ نام دکمه خیلی بلند است (حداکثر ۶۴ کاراکتر). یک نام کوتاه‌تر بفرست.", cancelKb);
      return true;
    }
    st.btnText = name;
    st.step = "btn_url";
    await putJSON(env, adminKey(uid), st, 3600);
    await say(
      env,
      chatId,
      "🔗 حالا لینک دکمه را بفرست.\n(مثلاً https://t.me/yourchannel یا @yourchannel)",
      cancelKb
    );
    return true;
  }

  if (st.step === "btn_url") {
    const url = normalizeUrl(text);
    if (!url) {
      await say(env, chatId, "⚠️ لینک معتبر نیست. یک لینک درست بفرست (مثلاً https://t.me/yourchannel).", cancelKb);
      return true;
    }
    st.btnUrl = url;
    const p = await sendPreview(env, chatId, st);
    if (!p.ok) {
      delete st.btnUrl;
      await say(env, chatId, "⚠️ تلگرام این لینک را قبول نکرد. لینک دیگری بفرست.", cancelKb);
      return true;
    }
    st.step = "confirm";
    await putJSON(env, adminKey(uid), st, 3600);
    return true;
  }

  // مرحلهٔ menu یا confirm: ادمین باید از دکمه‌ها استفاده کند
  await say(env, chatId, "👆 لطفاً از دکمه‌های پیام قبلی استفاده کن.");
  return true;
}

// ---------- ارسال دسته‌ای (هم بعد از تأیید، هم از Cron) ----------
export async function runBroadcastBatch(env) {
  if (!env.STATE) return;
  let job = await getJSON(env, JOB_KEY);
  if (!job || job.done) return;
  const now = Date.now();
  if (job.lockUntil > now || job.retryAt > now) return;

  job.lockUntil = now + 55000;
  await putJSON(env, JOB_KEY, job, WEEK);

  const budget = Number(env.BROADCAST_BUDGET) || 45; // سقف درخواست بیرونی در هر اجرا
  const reserve = 4; // برای ذخیرهٔ نهایی و پیام گزارش
  const deadline = now + 22000;
  let ops = 3;

  try {
    while (!job.done && ops < budget - reserve && Date.now() < deadline) {
      // صف خالی است: صفحهٔ بعدی یا مرحلهٔ بعدی
      if (!job.queue.length) {
        if (job.complete) {
          job.phase++;
          job.cursor = null;
          job.complete = false;
          if (job.phase >= PREFIXES.length) job.done = true;
          continue;
        }
        const page = await listKeys(env, PREFIXES[job.phase], job.cursor, 200);
        ops++;
        job.queue = page.names;
        job.cursor = page.cursor;
        job.complete = page.complete;
        continue;
      }

      const id = job.queue.shift();

      // کاربران قدیمی: اگر قبلاً در فهرست اصلی بوده‌اند، دوباره نفرست
      if (job.phase > 0) {
        ops++;
        if (await hasKey(env, `user:${id}`)) {
          job.skipped++;
          continue;
        }
      }

      const r = await tg(env, "copyMessage", {
        chat_id: id,
        from_chat_id: job.srcChat,
        message_id: job.srcMsg,
        ...(job.markup ? { reply_markup: job.markup } : {})
      });
      ops++;

      if (r.ok) {
        job.sent++;
        if (job.phase > 0) {
          await registerUser(env, { id });
          ops += 2;
        }
        continue;
      }

      const code = r.error_code;
      const desc = String(r.description || "");

      if (code === 429) {
        job.queue.unshift(id);
        job.retryAt = Date.now() + ((r.parameters?.retry_after || 5) + 1) * 1000;
        break;
      }
      if (/message to copy not found|message can't be copied/i.test(desc)) {
        job.done = true;
        job.error = desc;
        break;
      }
      if (code === 403 || (code === 400 && /chat not found|user is deactivated|PEER_ID_INVALID/i.test(desc))) {
        job.blocked++;
        if (job.phase === 0) {
          await removeUser(env, id);
          ops++;
        }
        continue;
      }
      job.failed++;
    }
  } catch (err) {
    console.error("broadcast batch error:", err?.message || err);
  } finally {
    job.lockUntil = 0;
    // اگر ادمین وسط کار /stopbroadcast زده باشد، نتیجهٔ آن را خراب نکنیم
    const latest = await getJSON(env, JOB_KEY);
    if (latest?.stopped) {
      job.done = true;
      job.stopped = true;
    }
    await putJSON(env, JOB_KEY, job, WEEK);

    if (job.done && !job.stopped) {
      const report = job.error
        ? `⛔ ارسال متوقف شد: ${job.error}\n\n📨 ارسال‌شده تا اینجا: ${job.sent}`
        : `✅ ارسال پیام همگانی تمام شد.\n\n📨 ارسال‌شده: ${job.sent}\n🚫 بلاک‌کرده/غیرفعال: ${job.blocked}\n⚠️ ناموفق: ${job.failed}`;
      await say(env, job.adminChat, report);
    }
  }
}
