import { generateQuestions } from "./ai/questions.js";
import { analyzePersonality, buildCaption } from "./ai/personality.js";
import { generateFlower, warmFlower } from "./somnium/generateFlower.js";
import { withTimeout } from "./ai/llm.js";
import { getLang, setLang, getState, setState, delState, getUsage, markUsed, clearUsed, DAY_MS, registerUser, removeUser } from "./store.js";
import { handleAdmin, runBroadcastBatch } from "./broadcast.js";

const DEFAULT_LANG = "en";

// name = نام انگلیسی (روی دکمه‌ها)، native = نام بومی (در پیام تأیید)
const LANGS = {
  fa: { name: "Persian", native: "فارسی", flag: "🇮🇷" },
  ru: { name: "Russian", native: "Русский", flag: "🇷🇺" },
  en: { name: "English", native: "English", flag: "🇬🇧" },
  zh: { name: "Chinese", native: "中文", flag: "🇨🇳" },
  ja: { name: "Japanese", native: "日本語", flag: "🇯🇵" },
  it: { name: "Italian", native: "Italiano", flag: "🇮🇹" }
};

const LANG_PICKER_TEXT = "🌍 Choose your language";

// ---------- متن‌های ربات به ۶ زبان ----------
const T = {
  en: {
    question: "Question",
    preparing:
      "✨ Creating 20 brand-new questions just for you… (about 15 seconds)\n\n🌐 Change language: /language",
    wait: (l) =>
      `🌸 Dear ${l}, please wait… analyzing your personality in depth (this may take up to a minute) 🔍`,
    dear: (l) => `🌸 Dear ${l}`,
    buttonsOnly: "❌ Please answer using the buttons only.",
    already: "❌ Already answered.",
    imgFail: "⚠️ Image generation failed.",
    analysisFail: "⚠️ Personality analysis failed. Please send /start to try again.",
    inProgress: "⏳ You haven't answered your previous questions yet. Please finish the questions above using the buttons before starting a new quiz.",
    preparingWait: "⏳ Your questions are still being prepared. Please wait a few seconds — the first question will appear here shortly. 🌸",
    limit: (date, time, zone) =>
      `🌙 Your psychologist is resting right now.\n\nEach person gets one session per day, and yours has already taken place today. 🌸\n\n🗓 Next session: ${date}, ${time} (${zone})\n\nPlease come back then. Thank you for your trust 💐`,
    feedbackAsk: "Was the personality analysis correct? Please submit your feedback.",
    yes: "✅ Yes",
    no: "❌ No",
    thanks: (r) => `Thank you for your feedback! Your response has been recorded: ${r}`,
    recorded: "Your feedback has been recorded!",
    disclaimer:
      "ℹ️ This analysis is based on your answers and is meant for fun and self-reflection; it is not a clinical diagnosis.",
    langDone: (n) => `✅ Language set to ${n}.\nSend /start to begin a new quiz.`,
    dev: (n) => `👋 Hello ${n}!\n\nHere is my info:\n\n🌐 GitHub: https://github.com/matinebadi\n📩 Telegram: https://t.me/Matineai\n\nFeel free to reach out!`
  },
  fa: {
    question: "سؤال",
    preparing:
      "✨ در حال ساخت ۲۰ سؤال کاملاً جدید فقط برای تو… (حدود ۱۵ ثانیه)\n\n🌐 تغییر زبان: /language",
    wait: (l) =>
      `🌸 ${l} عزیز، لطفاً صبر کن… در حال تحلیل دقیق شخصیت تو هستم (ممکن است تا یک دقیقه طول بکشد) 🔍`,
    dear: (l) => `🌸 ${l} عزیز`,
    buttonsOnly: "❌ لطفاً فقط با دکمه‌ها پاسخ بده.",
    already: "❌ قبلاً پاسخ داده‌ای.",
    imgFail: "⚠️ ساخت تصویر ناموفق بود.",
    analysisFail: "⚠️ تحلیل شخصیت انجام نشد. لطفاً دوباره /start را بزن.",
    inProgress: "⏳ هنوز به سؤال‌های قبلی پاسخ نداده‌ای. لطفاً قبل از شروع دوباره، با دکمه‌ها به سؤال‌های بالا پاسخ بده.",
    preparingWait: "⏳ سؤال‌های تو هنوز در حال آماده‌سازی است. لطفاً چند ثانیه صبر کن؛ اولین سؤال همین‌جا ظاهر می‌شود. 🌸",
    limit: (date, time, zone) =>
      `🌙 مشاور شما در حال استراحت است.\n\nهر نفر در روز فقط یک جلسه دارد و جلسهٔ امروز شما انجام شده است. 🌸\n\n🗓 جلسهٔ بعدی: ${date}، ساعت ${time} (${zone})\n\nلطفاً در آن زمان مراجعه کنید. سپاس از اعتماد شما 💐`,
    feedbackAsk: "آیا تحلیل شخصیت درست بود؟ لطفاً نظرت را ثبت کن.",
    yes: "✅ بله",
    no: "❌ خیر",
    thanks: (r) => `ممنون از بازخوردت! پاسخ تو ثبت شد: ${r}`,
    recorded: "بازخورد ثبت شد!",
    disclaimer:
      "ℹ️ این تحلیل بر پایهٔ پاسخ‌های تو و برای سرگرمی و خودشناسی است و تشخیص بالینی محسوب نمی‌شود.",
    langDone: (n) => `✅ زبان روی ${n} تنظیم شد.\nبرای شروع یک کوییز جدید /start را بزن.`,
    dev: (n) => `👋 سلام ${n}!\n\nاطلاعات من:\n\n🌐 گیت‌هاب: https://github.com/matinebadi\n📩 تلگرام: https://t.me/Matineai\n\nهر وقت خواستی پیام بده!`
  },
  ru: {
    question: "Вопрос",
    preparing:
      "✨ Создаю 20 совершенно новых вопросов специально для тебя… (около 15 секунд)\n\n🌐 Сменить язык: /language",
    wait: (l) =>
      `🌸 ${l}, подожди немного… я анализирую твою личность (это может занять до минуты) 🔍`,
    dear: (l) => `🌸 ${l}`,
    buttonsOnly: "❌ Пожалуйста, отвечай только с помощью кнопок.",
    already: "❌ Ты уже ответил(а).",
    imgFail: "⚠️ Не удалось создать изображение.",
    analysisFail: "⚠️ Не удалось выполнить анализ личности. Отправь /start, чтобы попробовать снова.",
    inProgress: "⏳ Ты ещё не ответил(а) на предыдущие вопросы. Пожалуйста, сначала ответь на вопросы выше с помощью кнопок.",
    preparingWait: "⏳ Твои вопросы ещё готовятся. Пожалуйста, подожди несколько секунд — первый вопрос скоро появится здесь. 🌸",
    limit: (date, time, zone) =>
      `🌙 Твой психолог сейчас отдыхает.\n\nУ каждого человека одна сессия в день, и твоя сегодняшняя уже состоялась. 🌸\n\n🗓 Следующая сессия: ${date}, ${time} (${zone})\n\nПриходи в это время. Спасибо за доверие 💐`,
    feedbackAsk: "Анализ получился точным? Пожалуйста, оставь отзыв.",
    yes: "✅ Да",
    no: "❌ Нет",
    thanks: (r) => `Спасибо за отзыв! Твой ответ записан: ${r}`,
    recorded: "Отзыв записан!",
    disclaimer:
      "ℹ️ Этот анализ основан на твоих ответах и предназначен для развлечения и самопознания; он не является клиническим диагнозом.",
    langDone: (n) => `✅ Язык изменён на ${n}.\nОтправь /start, чтобы начать новый тест.`,
    dev: (n) => `👋 Привет, ${n}!\n\nМоя информация:\n\n🌐 GitHub: https://github.com/matinebadi\n📩 Telegram: https://t.me/Matineai\n\nПиши в любое время!`
  },
  zh: {
    question: "问题",
    preparing:
      "✨ 正在为你生成 20 道全新的问题…（约 15 秒）\n\n🌐 切换语言：/language",
    wait: (l) =>
      `🌸 ${l}，请稍等…… 正在深入分析你的性格（最多可能需要一分钟）🔍`,
    dear: (l) => `🌸 亲爱的 ${l}`,
    buttonsOnly: "❌ 请只使用按钮作答。",
    already: "❌ 你已经回答过了。",
    imgFail: "⚠️ 图片生成失败。",
    analysisFail: "⚠️ 性格分析失败。请发送 /start 重试。",
    inProgress: "⏳ 你还没有回答完之前的问题。请先用按钮回答上面的问题，再开始新的测试。",
    preparingWait: "⏳ 你的问题还在准备中。请稍等几秒，第一个问题很快就会出现在这里。🌸",
    limit: (date, time, zone) =>
      `🌙 你的心理咨询师正在休息。\n\n每人每天只有一次咨询机会，你今天的咨询已经完成。🌸\n\n🗓 下次咨询时间：${date} ${time}（${zone}）\n\n请届时再来。感谢你的信任 💐`,
    feedbackAsk: "这份性格分析准确吗？请提交你的反馈。",
    yes: "✅ 是",
    no: "❌ 否",
    thanks: (r) => `感谢你的反馈！你的回答已记录：${r}`,
    recorded: "反馈已记录！",
    disclaimer: "ℹ️ 本分析基于你的回答，仅供娱乐和自我了解，并非临床诊断。",
    langDone: (n) => `✅ 语言已设置为${n}。\n发送 /start 开始新的测试。`,
    dev: (n) => `👋 你好 ${n}！\n\n这是我的信息：\n\n🌐 GitHub: https://github.com/matinebadi\n📩 Telegram: https://t.me/Matineai\n\n欢迎随时联系我！`
  },
  ja: {
    question: "質問",
    preparing:
      "✨ あなただけの新しい20問を作成中です…（約15秒）\n\n🌐 言語の変更：/language",
    wait: (l) =>
      `🌸 ${l}さん、少々お待ちください…性格を詳しく分析しています（最大1分ほどかかります）🔍`,
    dear: (l) => `🌸 ${l}さんへ`,
    buttonsOnly: "❌ ボタンだけで回答してください。",
    already: "❌ すでに回答済みです。",
    imgFail: "⚠️ 画像の生成に失敗しました。",
    analysisFail: "⚠️ 性格分析に失敗しました。/start を送ってもう一度お試しください。",
    inProgress: "⏳ 前の質問にまだ回答していません。新しく始める前に、上の質問にボタンで回答してください。",
    preparingWait: "⏳ 質問はまだ準備中です。数秒お待ちください。最初の質問がまもなくここに表示されます。🌸",
    limit: (date, time, zone) =>
      `🌙 あなたの心理カウンセラーは今お休み中です。\n\n1人1日1回のセッションで、今日の分はすでに完了しています。🌸\n\n🗓 次回のセッション：${date} ${time}（${zone}）\n\nその時間にまたお越しください。ご利用ありがとうございます 💐`,
    feedbackAsk: "性格分析は当たっていましたか？フィードバックをお願いします。",
    yes: "✅ はい",
    no: "❌ いいえ",
    thanks: (r) => `フィードバックありがとうございます！回答を記録しました：${r}`,
    recorded: "フィードバックを記録しました！",
    disclaimer:
      "ℹ️ この分析はあなたの回答に基づく娯楽・自己理解のためのもので、臨床的な診断ではありません。",
    langDone: (n) => `✅ 言語を${n}に設定しました。\n/start を送って新しいクイズを始めましょう。`,
    dev: (n) => `👋 こんにちは、${n}さん！\n\n私の情報です：\n\n🌐 GitHub: https://github.com/matinebadi\n📩 Telegram: https://t.me/Matineai\n\nお気軽にご連絡ください！`
  },
  it: {
    question: "Domanda",
    preparing:
      "✨ Sto creando 20 domande tutte nuove solo per te… (circa 15 secondi)\n\n🌐 Cambia lingua: /language",
    wait: (l) =>
      `🌸 ${l}, attendi un attimo… sto analizzando la tua personalità in profondità (può richiedere fino a un minuto) 🔍`,
    dear: (l) => `🌸 Ciao ${l}`,
    buttonsOnly: "❌ Rispondi usando solo i pulsanti.",
    already: "❌ Hai già risposto.",
    imgFail: "⚠️ Generazione dell'immagine non riuscita.",
    analysisFail: "⚠️ Analisi della personalità non riuscita. Invia /start per riprovare.",
    inProgress: "⏳ Non hai ancora risposto alle domande precedenti. Prima di iniziare un nuovo quiz, rispondi alle domande qui sopra usando i pulsanti.",
    preparingWait: "⏳ Le tue domande sono ancora in preparazione. Attendi qualche secondo: la prima domanda comparirà presto qui. 🌸",
    limit: (date, time, zone) =>
      `🌙 Il tuo psicologo si sta riposando.\n\nOgni persona ha una sola seduta al giorno e la tua di oggi è già stata fatta. 🌸\n\n🗓 Prossima seduta: ${date}, ${time} (${zone})\n\nTorna a trovarci a quell'ora. Grazie per la fiducia 💐`,
    feedbackAsk: "L'analisi della personalità era corretta? Lascia il tuo feedback.",
    yes: "✅ Sì",
    no: "❌ No",
    thanks: (r) => `Grazie per il feedback! La tua risposta è stata registrata: ${r}`,
    recorded: "Feedback registrato!",
    disclaimer:
      "ℹ️ Questa analisi si basa sulle tue risposte ed è pensata per divertimento e riflessione personale; non è una diagnosi clinica.",
    langDone: (n) => `✅ Lingua impostata su ${n}.\nInvia /start per iniziare un nuovo quiz.`,
    dev: (n) => `👋 Ciao ${n}!\n\nEcco le mie info:\n\n🌐 GitHub: https://github.com/matinebadi\n📩 Telegram: https://t.me/Matineai\n\nScrivimi quando vuoi!`
  }
};

// ---------- محدودیت روزانه ----------
// منطقهٔ زمانی هر زبان برای نمایش «زمان جلسهٔ بعدی» (فارسی: تاریخ شمسی)
const TZ = {
  en: { locale: "en-GB", tz: "UTC", zone: "UTC" },
  fa: { locale: "fa-IR", tz: "Asia/Tehran", zone: "به وقت تهران" },
  ru: { locale: "ru-RU", tz: "Europe/Moscow", zone: "МСК" },
  zh: { locale: "zh-CN", tz: "Asia/Shanghai", zone: "北京时间" },
  ja: { locale: "ja-JP", tz: "Asia/Tokyo", zone: "日本時間" },
  it: { locale: "it-IT", tz: "Europe/Rome", zone: "ora italiana" }
};

function formatNext(ms, lang) {
  const c = TZ[lang] || TZ.en;
  const d = new Date(ms);
  const date = new Intl.DateTimeFormat(c.locale, { timeZone: c.tz, year: "numeric", month: "long", day: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat(c.locale, { timeZone: c.tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return { date, time, zone: c.zone };
}

// ادمین‌ها (اختیاری): شناسهٔ عددی تلگرام با کاما در متغیر ADMIN_IDS؛ بدون محدودیت روزانه
const isAdminUser = (env, uid) =>
  String(env.ADMIN_IDS || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .includes(String(uid));

// ---------- ابزارهای کمکی ----------
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// متن مدل را برای تلگرام (HTML) آماده می‌کند: **bold** -> <b>
function toTelegramHtml(text) {
  return escapeHtml(text)
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
}

function toPlain(text) {
  return text.replace(/^#+\s*/gm, "").replace(/\*\*/g, "");
}

function splitText(text, max = 3800) {
  const chunks = [];
  let cur = "";
  for (const para of text.split(/\n\s*\n/)) {
    if (cur && (cur + "\n\n" + para).length > max) {
      chunks.push(cur);
      cur = para;
    } else {
      cur = cur ? cur + "\n\n" + para : para;
    }
    while (cur.length > max) {
      chunks.push(cur.slice(0, max));
      cur = cur.slice(max);
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

async function sendLong(chatId, text, env, html = false) {
  for (const chunk of splitText(text)) {
    await sendMessage(chatId, chunk, env, html);
  }
}

function userLabel(state) {
  const shown = escapeHtml(state.firstName || state.name || "");
  return state.username
    ? `<a href="https://t.me/${state.username}">${shown}</a>`
    : shown;
}

// سؤال‌ها و گزینهٔ انتخاب‌شده برای مدل تحلیل
function buildQA(state) {
  return state.questions.map((q, i) => {
    const letter = state.answers[i];
    return { question: q.question, answer: q.options[letter] || String(letter) };
  });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "POST") return new Response("Ok");

    // اگر WEBHOOK_SECRET تنظیم شده باشد، فقط درخواست‌های خود تلگرام پذیرفته می‌شوند
    if (env.WEBHOOK_SECRET && request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
      return new Response("Forbidden", { status: 403 });
    }

    const body = await request.json();

    const chatId =
      body.message?.chat?.id || body.callback_query?.message?.chat?.id;

    const from = body.message?.from || body.callback_query?.from;
    const userId = from?.id || chatId;
    const username = from?.username || null;
    const firstName = from?.first_name || null;

    const textMessage = body.message?.text;
    const callbackData = body.callback_query?.data;

    // کاربر ربات را بلاک کرد → از فهرست ارسال همگانی حذف؛ دوباره استارت کرد → برگردان
    const mcm = body.my_chat_member;
    if (mcm?.chat?.type === "private") {
      const status = mcm.new_chat_member?.status;
      if (status === "kicked") await removeUser(env, mcm.chat.id);
      else if (status === "member") await registerUser(env, mcm.from);
      return new Response("Ok");
    }

    if (!chatId) return new Response("Ok");

    // ذخیرهٔ شناسهٔ کاربر (فقط چت خصوصی، فقط بار اول) برای ارسال پیام همگانی
    const chatType = body.message?.chat?.type || body.callback_query?.message?.chat?.type;
    if (from && !from.is_bot && chatType === "private") ctx.waitUntil(registerUser(env, from));

    // دستورهای ادمین (/broadcast و /stopbroadcast)
    if (isAdminUser(env, userId) && chatType === "private") {
      if (await handleAdmin(body, env, ctx)) return new Response("Ok");
    }

    // زبان ذخیره‌شدهٔ کاربر (در KV)؛ پیش‌فرض انگلیسی
    const userLang = (await getLang(env, chatId)) || DEFAULT_LANG;

    // --- /dev ---
    if (textMessage === "/dev") {
      const who = username ? "@" + username : firstName || "";
      await sendMessage(chatId, (T[userLang] || T.en).dev(who), env, false);
      return new Response("Ok");
    }

    // --- feedback ---
    // بدون KV: همه‌چیز از خود پیام تلگرام خوانده می‌شود (دکمه‌ها روی پیامی هستند که ریپلای به تصویر تحلیل است)
    if (callbackData?.startsWith("feedback_")) {
      const [kind, cbLang] = callbackData.split(":");
      const isYes = kind === "feedback_yes";
      const t = T[cbLang] || T[userLang] || T.en;
      const cbMsg = body.callback_query.message;
      const orig = cbMsg?.reply_to_message;

      const shownFeedback = isYes ? t.yes : t.no;
      await editMessageText(chatId, cbMsg.message_id, t.thanks(shownFeedback), env); // دکمه‌ها هم حذف می‌شوند
      await answerCallback(body.callback_query.id, t.recorded, env);

      // بدون CHANNEL_ID چیزی به کانال فرستاده نمی‌شود
      if (env.CHANNEL_ID) try {
        const CHANNEL_ID = env.CHANNEL_ID;
        const analysisPlain = orig?.caption || orig?.text || "";
        const photoId = orig?.photo?.length ? orig.photo[orig.photo.length - 1].file_id : null;
        const who = username ? "@" + username : firstName || String(chatId);
        const timestamp = new Date().toLocaleString("en-US", { timeZone: "UTC" });
        const header =
          `🌸 User: ${who}\nLang: ${cbLang || userLang}\nFeedback: ${isYes ? "✅ Yes" : "❌ No"}\n🕒 ${timestamp} UTC`;

        if (photoId) await sendPhoto(CHANNEL_ID, photoId, header, env, false);
        else await sendMessage(CHANNEL_ID, header, env, false);

        if (analysisPlain) await sendLong(CHANNEL_ID, analysisPlain, env, false);
      } catch (err) {
        console.error("Failed to send feedback to channel:", err);
      }

      return new Response("Ok");
    }

    // --- انتخاب زبان (دکمه‌های /language) ---
    if (callbackData?.startsWith("setlang_")) {
      const code = callbackData.slice("setlang_".length);
      if (!LANGS[code]) {
        await answerCallback(body.callback_query.id, "✔️", env);
        return new Response("Ok");
      }
      await setLang(env, chatId, code);
      // کوییز نیمه‌کارهٔ قبلی (با زبان قبلی) را پاک می‌کنیم تا /start جدید با زبان تازه شروع شود
      await delState(env, chatId);
      await answerCallback(body.callback_query.id, `✅ ${LANGS[code].native}`, env);
      await editMessageText(
        chatId,
        body.callback_query.message.message_id,
        T[code].langDone(LANGS[code].native),
        env
      );
      return new Response("Ok");
    }

    // --- /language ---
    if (textMessage?.startsWith("/language")) {
      const codes = Object.keys(LANGS);
      const rows = [];
      for (let i = 0; i < codes.length; i += 2) {
        rows.push(
          codes.slice(i, i + 2).map((c) => ({
            text: `${LANGS[c].flag} ${LANGS[c].name}`,
            callback_data: `setlang_${c}`
          }))
        );
      }
      await sendMessageWithMarkup(chatId, LANG_PICKER_TEXT, env, { inline_keyboard: rows });
      return new Response("Ok");
    }

    let state = await getState(env, chatId);

    // --- جلوگیری از تایپ دستی در طول کوییز ---
    if (body.message && state && !textMessage?.startsWith("/")) {
      await sendMessage(chatId, (T[state.lang] || T.en).buttonsOnly, env);
      return new Response("Ok");
    }

    // --- /start ---
    if (textMessage?.startsWith("/start")) {
      const lang = userLang;
      const t = T[lang] || T.en;

      // قانون ۱: کوییز قبلی هنوز تمام نشده → اخطار (سؤال‌های در حال ساخت ۴۵ ثانیه معتبرند؛ بعدش گیرکرده حساب می‌شود)
      if (state) {
        const preparing = !state.questions && Date.now() - (state.createdAt || 0) < 45000;
        if (state.questions || preparing) {
          const ts = T[state.lang] || t;
          await sendMessage(chatId, preparing ? ts.preparingWait : ts.inProgress, env);
          return new Response("Ok");
        }
      }

      // قانون ۲: هر کاربر روزی یک بار (از لحظهٔ شروع تحلیل، ۲۴ ساعت)
      if (!isAdminUser(env, userId)) {
        const used = await getUsage(env, userId);
        if (used?.at && Date.now() < used.at + DAY_MS) {
          const { date, time, zone } = formatNext(used.at + DAY_MS, lang);
          await sendMessage(chatId, t.limit(date, time, zone), env);
          return new Response("Ok");
        }
      }

      const sid = crypto.randomUUID();

      const st = {
        id: sid,
        createdAt: Date.now(),
        lang,
        currentQuestion: 0,
        answers: {},
        questions: null,
        name: username || firstName || "friend",
        username,
        firstName,
        lastMessageId: null
      };
      await setState(env, chatId, st);

      st.lastMessageId = await sendMessageWithMarkup(chatId, t.preparing, env);
      await setState(env, chatId, st);

      // ساخت ۲۰ سؤال جدید با AI (به زبان انتخابی کاربر)
      ctx.waitUntil(
        (async () => {
          try {
            const questions = await generateQuestions(lang, env);
            const cur = await getState(env, chatId);
            if (!cur || cur.id !== sid) return; // کاربر دوباره /start زده است
            cur.questions = questions;
            cur.lastMessageId = await sendQuestion(chatId, 0, env, cur, cur.lastMessageId);
            await setState(env, chatId, cur);
          } catch (err) {
            console.error("Question generation failed:", err);
            const cur = await getState(env, chatId);
            if (cur?.id === sid) await delState(env, chatId);
            await sendMessage(chatId, t.analysisFail, env);
          }
        })()
      );

      return new Response("Ok");
    }

    // --- پاسخ به سؤال ---
    if (callbackData && state) {
      if (!state.questions || !["A", "B", "C", "D"].includes(callbackData)) {
        await answerCallback(body.callback_query.id, "✔️", env);
        return new Response("Ok");
      }

      const t = T[state.lang] || T.en;
      const idx = state.currentQuestion;
      if (!state.questions[idx]) return new Response("Ok");

      if (state.answers[idx]) {
        await answerCallback(body.callback_query.id, t.already, env);
        return new Response("Ok");
      }

      state.answers[idx] = callbackData;
      state.currentQuestion++;

      await answerCallback(body.callback_query.id, `✅ ${callbackData}`, env);

      if (state.currentQuestion < state.questions.length) {
        state.lastMessageId = await sendQuestion(
          chatId,
          state.currentQuestion,
          env,
          state,
          state.lastMessageId
        );
        await setState(env, chatId, state);
        return new Response("Ok");
      }

      // --- تحلیل نهایی ---
      const label = userLabel(state);
      await editMessageText(chatId, state.lastMessageId, t.wait(label), env, true);

      const lang = state.lang;
      const qa = buildQA(state);
      const plainName = state.name;

      await delState(env, chatId);

      // مصرف روزانه همین‌جا ثبت می‌شود (نه بعد از تحلیل)؛ اگر تحلیل شکست بخورد، پس داده می‌شود
      const admin = isAdminUser(env, userId);
      if (!admin) await markUsed(env, userId);
      const refund = async () => {
        if (!admin) await clearUsed(env, userId);
      };

      ctx.waitUntil(
        (async () => {
          const t0 = Date.now();
          let settled = false;
          // waitUntil حدود ۳۰ ثانیه فرصت دارد و بعد از آن بی‌صدا قطع می‌شود.
          // اگر کار تا ۲۸ ثانیه تمام نشد، حداقل پیام خطا می‌فرستیم.
          const watchdog = setTimeout(async () => {
            if (settled) return;
            settled = true;
            try {
              await refund();
              await sendMessage(chatId, t.analysisFail, env);
            } catch {}
          }, 28000);

          try {
            warmFlower(); // آماده‌سازی Dream همزمان با کار AI
            const { sections, headline, flowerDescription } = await analyzePersonality(qa, plainName, lang, env);

            if (!sections) {
              if (!settled) {
                settled = true;
                await refund();
                await sendMessage(chatId, t.analysisFail, env);
              }
              return;
            }

            const safePrompt = (flowerDescription || "a single blooming pink peony with soft petals and green leaves, natural light").slice(0, 400);
            // ساخت تصویر فقط با زمان باقی‌مانده؛ نیامد، تحلیل بدون تصویر فرستاده می‌شود
            const flowerBudget = Math.min(20000, 25500 - (Date.now() - t0));
            const flowerUrl =
              flowerBudget > 4000
                ? await withTimeout(generateFlower(safePrompt, true, Date.now() + flowerBudget), flowerBudget).catch(() => null)
                : null;

            if (settled) return; // watchdog قبلاً پیام خطا داده
            settled = true;

            // تحلیل داخل کپشن تصویر است (حداکثر ۱۰۲۴ کاراکتر؛ buildCaption تضمین می‌کند)
            const { html: caption } = buildCaption({ headerHtml: t.dear(label), headline, sections });

            let mainMsgId;
            if (flowerUrl) {
              mainMsgId = await sendPhoto(chatId, flowerUrl, caption, env, true);
            }
            if (!mainMsgId) {
              // تصویر نیامد: همان متن را به‌صورت پیام می‌فرستیم
              mainMsgId = await sendMessage(chatId, caption + "\n\n" + t.imgFail, env, true);
            }

            // پیام بازخورد ریپلای به پیام اصلی است تا هنگام کلیک، تحلیل و تصویر در دسترس باشد
            await sendMessage(chatId, t.disclaimer + "\n\n" + t.feedbackAsk, env, false, {
              reply_markup: {
                inline_keyboard: [
                  [
                    { text: t.yes, callback_data: `feedback_yes:${lang}` },
                    { text: t.no, callback_data: `feedback_no:${lang}` }
                  ]
                ]
              },
              ...(mainMsgId
                ? { reply_parameters: { message_id: mainMsgId, allow_sending_without_reply: true } }
                : {})
            });
          } catch (err) {
            console.error(err);
            if (!settled) {
              settled = true;
              await refund();
              await sendMessage(chatId, t.analysisFail, env);
            }
          } finally {
            clearTimeout(watchdog);
          }
        })()
      );

      return new Response("Ok");
    }

    // دکمهٔ قدیمی که دیگر وضعیتی برایش نیست: فقط لودینگ را ببند
    if (callbackData) {
      await answerCallback(body.callback_query.id, "✔️", env);
    }

    return new Response("Ok");
  },

  // Cron هر دقیقه: ادامهٔ ارسال همگانی (اگر کاری در صف باشد)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runBroadcastBatch(env));
  }
};

// ---------- توابع تلگرام ----------
async function sendQuestion(chatId, index, env, state, messageId = null) {
  const q = state.questions[index];
  const t = T[state.lang];
  const keyboard = {
    inline_keyboard: [
      [{ text: "A", callback_data: "A" }, { text: "B", callback_data: "B" }],
      [{ text: "C", callback_data: "C" }, { text: "D", callback_data: "D" }]
    ]
  };

  const text =
    `${t.question} ${index + 1}/${state.questions.length}\n\n` +
    `${q.question}\n\n` +
    `A) ${q.options.A}\nB) ${q.options.B}\nC) ${q.options.C}\nD) ${q.options.D}`;

  const body = { chat_id: chatId, text, reply_markup: keyboard };
  if (messageId) body.message_id = messageId;

  const url = messageId
    ? `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/editMessageText`
    : `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  if (!messageId) {
    const data = await res.json();
    return data.result.message_id;
  }
  return messageId;
}

async function sendMessageWithMarkup(chatId, text, env, markup = null) {
  const body = { chat_id: chatId, text };
  if (markup) body.reply_markup = markup;
  const res = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );
  const data = await res.json();
  return data.result.message_id;
}

async function editMessageText(chatId, messageId, text, env, html = false) {
  const body = { chat_id: chatId, message_id: messageId, text };
  if (html) body.parse_mode = "HTML";
  await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/editMessageText`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );
}

async function answerCallback(id, text, env) {
  await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/answerCallbackQuery`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callback_query_id: id, text })
    }
  );
}

async function sendPhoto(chatId, url, caption, env, html = false, extra = {}) {
  const body = { chat_id: chatId, photo: url, caption, ...extra };
  if (html) body.parse_mode = "HTML";
  const res = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );
  const data = await res.json().catch(() => null);
  if (!data?.ok) console.error("sendPhoto failed:", chatId, JSON.stringify(data));
  return data?.result?.message_id || null;
}

async function sendMessage(chatId, text, env, html = false, extra = {}) {
  const body = { chat_id: chatId, text, ...extra };
  if (html) body.parse_mode = "HTML";
  const res = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );
  const data = await res.json().catch(() => null);
  if (!data?.ok) console.error("sendMessage failed:", chatId, JSON.stringify(data));
  return data?.result?.message_id || null;
}

