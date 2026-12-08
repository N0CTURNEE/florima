# 🌸 Florima

<p align="center">
  <strong>Discover Your Personality. Express It Through Flowers.</strong>
</p>

<p align="center">
  An AI-powered multilingual Telegram bot that transforms personality quizzes into personalized flower artwork.
</p>

<p align="center">
  <a href="https://t.me/Florimabot">
    <img src="https://img.shields.io/badge/Telegram-TRY%20FLORIMA-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" alt="Try Florima on Telegram" />
  </a>
</p>

<p align="center">
  <a href="https://t.me/Florimabot">🚀 Open @Florimabot</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/JavaScript-ES2022-yellow?style=for-the-badge&logo=javascript&logoColor=black" />
  <img src="https://img.shields.io/badge/Cloudflare-Workers-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" />
  <img src="https://img.shields.io/badge/AI-Gemini%20%7C%20Llama-4285F4?style=for-the-badge" />
  <img src="https://img.shields.io/badge/Platform-Telegram-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" />
</p>

---

## ✨ Overview

**Florima** is an AI-powered Telegram bot that combines personality exploration, multilingual interaction, and AI-generated flower artwork into one interactive experience.

Users answer 20 personalized multiple-choice questions, receive an AI-generated personality analysis, and get a flower artwork inspired by their individual personality.

AI-generated questions help create a dynamic experience, with a built-in fallback question bank to maintain functionality when needed.

## 🌍 Multilingual Experience

Florima supports six languages:

| Language | Code |
|---|---|
| 🇮🇷 Persian | `fa` |
| 🇬🇧 English | `en` |
| 🇷🇺 Russian | `ru` |
| 🇨🇳 Chinese | `zh` |
| 🇯🇵 Japanese | `ja` |
| 🇮🇹 Italian | `it` |

Language selection is saved for each user, allowing them to continue interacting in their preferred language.

## 🚀 Features

- 🧠 **AI Personality Analysis** — Analyze user responses and generate personalized personality insights.
- 🎯 **20 Interactive Questions** — Each quiz contains 20 multiple-choice questions with four distinct answer options.
- 🔄 **AI-Generated Questions** — Generate questions dynamically, with fallback questions available when needed.
- 🌸 **Personalized Flower Generation** — Create flower artwork based on the personality analysis.
- 🌐 **Six Languages** — Support for six languages across quiz interactions and results.
- 💬 **Interactive Telegram Experience** — Answer questions using inline buttons directly inside Telegram.
- ⏳ **Daily Usage Limit** — Regular users can complete one quiz every 24 hours.
- 💾 **Persistent User Data** — Store language preferences, quiz progress, and usage information using Cloudflare KV.
- 🔁 **AI Provider Fallback** — Switch between available AI providers when a provider is slow or unavailable.
- 📝 **User Feedback** — Collect feedback about personality analysis results.
- 📢 **Broadcast System** — Send announcements and messages to registered bot users.
- 🔐 **Webhook Verification** — Validate incoming Telegram webhook requests using a secret token.
- ⚡ **Serverless Deployment** — Run the bot on Cloudflare Workers without managing a traditional server.

## 🧠 Personality Quiz

The quiz explores different aspects of a user's personality through four main areas:

1. **Emotional World** — Feelings, stress, mood, and self-awareness.
2. **Social Life** — Friendships, relationships, communication, and social behavior.
3. **Thinking Style** — Decision-making, creativity, problem-solving, and curiosity.
4. **Lifestyle & Motivation** — Goals, habits, values, work style, and motivation.

Each question provides four possible answers representing different personality tendencies.

There are no right or wrong answers. The goal is to explore individual preferences and behavioral patterns.

## 🌸 Personalized Flower Artwork

After completing the quiz:

1. User responses are collected.
2. AI analyzes the answers.
3. A personalized personality description is generated.
4. A flower description is created based on the analysis.
5. The flower image is generated and delivered through Telegram.

The generated artwork is intended to visually represent the user's personality analysis.

## 🤖 AI Architecture

Florima uses multiple AI providers to improve reliability and reduce dependency on a single model.

**AI question generation and personality analysis:**

- Google Gemini models
- Cloudflare Workers AI
- Meta Llama 3.3 70B
- Meta Llama 3.1 8B

The AI integration includes:

- Provider fallback and delayed parallel execution.
- Request timeouts and deadlines.
- JSON-based structured responses.
- Language validation.
- Fallback question generation when AI responses are unavailable or invalid.

## 🏗️ System Architecture

```mermaid
flowchart TD
    A["Telegram User"] --> B["Telegram Bot API"]
    B --> C["Cloudflare Worker"]
    C --> D["Language & User State"]
    D --> E["AI Question Generation"]
    E --> F["20 Interactive Questions"]
    F --> G["User Answers"]
    G --> H["AI Personality Analysis"]
    H --> I["Flower Description"]
    I --> J["AI Flower Generation"]
    J --> K["Personalized Results"]
    K --> B

    D <--> L["Cloudflare KV"]
    E --> M["Gemini / Workers AI"]
    H --> M
    J --> N["Dream.ai Image Service"]
```

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| JavaScript (ES Modules) | Application logic |
| Cloudflare Workers | Serverless runtime |
| Cloudflare Workers AI | AI inference |
| Google Gemini API | Question generation and personality analysis |
| Meta Llama | Alternative AI models |
| Cloudflare KV | Persistent user data |
| Telegram Bot API | Bot interaction |
| Dream.ai | Flower image generation |
| Wrangler CLI | Development and deployment |

## 📂 Project Structure

```text
Florima/
│
├── ai/
│   ├── langcheck.js       # Language validation and normalization
│   ├── llm.js             # AI provider management and fallback
│   ├── personality.js     # Personality analysis and captions
│   └── questions.js       # AI-powered question generation
│
├── quiz/
│   └── questions.js       # Fallback question bank
│
├── somnium/
│   ├── generateFlower.js  # Flower generation integration
│   └── somnium.js         # Image generation service
│
├── broadcast.js           # Admin broadcast functionality
├── index.js               # Main Cloudflare Worker entry point
├── store.js               # User state and KV storage
│
├── wrangler.example.toml  # Cloudflare configuration template
├── package.json           # Dependencies and scripts
├── package-lock.json      # Dependency lock file
├── .gitignore
└── README.md
```

## ⚙️ Getting Started

### Prerequisites

Before running Florima, you need:

- [Node.js](https://nodejs.org/)
- A [Cloudflare](https://dash.cloudflare.com/) account
- A Telegram bot token from [@BotFather](https://t.me/BotFather)
- A Google Gemini API key (optional, but recommended)

### 1. Clone the Repository

```bash
git clone https://github.com/N0CTURNEE/florima.git
cd florima
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Cloudflare

Copy the example configuration:

```bash
cp wrangler.example.toml wrangler.toml
```

Authenticate with Cloudflare:

```bash
npx wrangler login
```

### 4. Create a Cloudflare KV Namespace

```bash
npx wrangler kv namespace create STATE
```

Copy the generated namespace ID into `wrangler.toml`:

```toml
[[kv_namespaces]]
binding = "STATE"
id = "YOUR_KV_NAMESPACE_ID"
```

Also configure your administrator Telegram user IDs:

```toml
[vars]
ADMIN_IDS = "YOUR_TELEGRAM_USER_ID"
CHANNEL_ID = ""
```

`CHANNEL_ID` is optional and can be used to receive user feedback.

### 5. Configure Secrets

Add your Telegram bot token:

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
```

Add a webhook verification secret:

```bash
npx wrangler secret put WEBHOOK_SECRET
```

Optionally, add your Gemini API key:

```bash
npx wrangler secret put GEMINI_API_KEY
```

Never place private API keys or bot tokens directly inside source files or commit them to GitHub.

### 6. Deploy

```bash
npm run deploy
```

After deployment, Cloudflare will provide your Worker URL.

Example:

```text
https://florima-v2-bot.YOUR_SUBDOMAIN.workers.dev
```

### 7. Configure the Telegram Webhook

Replace the placeholders with your actual credentials and Worker URL:

```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
-d "url=<YOUR_WORKER_URL>" \
-d "secret_token=<WEBHOOK_SECRET>" \
-d 'allowed_updates=["message","callback_query","my_chat_member"]'
```

Your Telegram bot is now connected to Cloudflare Workers.

## 💻 Local Development

Start the local development server:

```bash
npm run dev
```

For local testing, create a `.dev.vars` file:

```env
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
WEBHOOK_SECRET=your_webhook_secret
GEMINI_API_KEY=your_gemini_api_key
```

The `.dev.vars` file is excluded from Git through `.gitignore`.

## ⚙️ Configuration Reference

| Variable / Secret | Required | Description |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Yes | Telegram bot authentication |
| `WEBHOOK_SECRET` | Recommended | Telegram webhook verification |
| `GEMINI_API_KEY` | Optional | Google Gemini API access |
| `GEMINI_MODEL` | Optional | Customize Gemini model selection |
| `ADMIN_IDS` | For admin features | Comma-separated Telegram admin IDs |
| `CHANNEL_ID` | Optional | Channel for user feedback |
| `BROADCAST_BUDGET` | Optional | External request budget per broadcast execution |

Cloudflare bindings:

| Binding | Purpose |
|---|---|
| `AI` | Cloudflare Workers AI |
| `STATE` | Persistent KV storage |

## 📋 Bot Commands

| Command | Description |
|---|---|
| `/start` | Start the personality quiz |
| `/language` | Change the preferred language |
| `/broadcast` | Start an admin broadcast |
| `/stopbroadcast` | Stop an active broadcast |

Admin commands are restricted to the Telegram IDs configured in `ADMIN_IDS`.

## 🔒 Privacy & Security

- Telegram bot credentials are stored as Cloudflare secrets.
- User preferences and quiz state are stored in Cloudflare KV.
- Webhook requests can be verified using `WEBHOOK_SECRET`.
- User feedback is sent to a channel only when `CHANNEL_ID` is configured.

**Privacy notice:** When feedback forwarding is enabled, the configured channel may receive the user's name or username, generated image, and personality analysis. Make this clear to users before enabling this feature.

## ⚠️ Important Notes

- Personality analysis is intended for entertainment and self-reflection, not clinical or psychological diagnosis.
- AI-generated questions and personality interpretations may occasionally be inaccurate.
- Flower image generation relies on an unofficial integration with Dream.ai. Its availability and behavior may change without notice.
- External AI and image services may have rate limits, usage restrictions, or availability issues.
- The daily quiz limit is 24 hours from the start of the analysis after the user completes the quiz. Administrators are exempt from this limit.

## 📜 License

This project is distributed under the license included in the repository.

---

<p align="center">
  <strong>🌸 Florima — Every Personality Has a Flower.</strong>
</p>

<p align="center">
  <a href="https://t.me/Florimabot">Try the live bot: @Florimabot</a>
</p>
