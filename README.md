# 🌸 Florima

A multilingual Telegram bot (en, fa, ru, zh, ja, it) that runs a personality quiz, analyzes the answers with AI and generates a flower image. Runs on Cloudflare Workers.

ربات تلگرام چندزبانه: کوییز شخصیت، تحلیل با هوش مصنوعی و ساخت تصویر گل، روی Cloudflare Workers.

## راه‌اندازی

```bash
npm install
cp wrangler.example.toml wrangler.toml
npx wrangler login
npx wrangler kv namespace create STATE   # id را در wrangler.toml بگذار
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put WEBHOOK_SECRET   # یک رشتهٔ تصادفی (حروف، عدد، _ و -)
npx wrangler secret put GEMINI_API_KEY   # اختیاری
npm run deploy
```

سپس وبهوک را ثبت کن:

```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  -d "url=<WORKER_URL>" \
  -d "secret_token=<WEBHOOK_SECRET>" \
  -d 'allowed_updates=["message","callback_query","my_chat_member"]'
```

## تنظیمات

| نام | توضیح |
|---|---|
| `ADMIN_IDS` | شناسهٔ ادمین‌ها (با کاما) برای `/broadcast` و `/stopbroadcast` |
| `CHANNEL_ID` | اختیاری؛ کانال دریافت بازخوردها |
| `GEMINI_MODEL` | اختیاری؛ تغییر مدل Gemini |
| `BROADCAST_BUDGET` | اختیاری؛ سقف درخواست هر اجرای ارسال همگانی |

## حریم خصوصی

اگر `CHANNEL_ID` تنظیم شود، با ثبت بازخورد، نام کاربری (یا نام) کاربر، تصویر و متن تحلیل به آن کانال فرستاده می‌شود. این را به کاربران اطلاع بده.

## نکته

ساخت تصویر از رابط غیررسمی dream.ai استفاده می‌کند و ممکن است هر زمان از کار بیفتد. پیش از استفاده، شرایط آن سرویس را بررسی کن.
