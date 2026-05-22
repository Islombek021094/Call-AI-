# Uzbek Fastfood Realtime Voice Assistant

A full working Node.js + Express project using the OpenAI Realtime API with WebRTC. The browser captures microphone audio, sends it to the Realtime API, and plays the AI assistant's spoken response in real time.

The assistant speaks Uzbek and acts as a fastfood call center agent. It greets the customer, asks for the order, quantity, address, payment type, repeats the summary, and confirms the order.

## Project structure

```text
server.js
public/index.html
public/app.js
public/admin.html
public/admin.js
.env.example
package.json
README.md
```

## Requirements

- Node.js 18.17 or newer
- OpenAI API key with access to the Realtime API
- A modern browser with microphone permission enabled

## Setup

Install dependencies:

```bash
npm install
```

Create your local environment file:

```bash
cp .env.example .env
```

On Windows PowerShell, you can use:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and set your API key:

```env
OPENAI_API_KEY=sk-your-real-openai-api-key
PORT=3000
TELEGRAM_BOT_TOKEN=123456789:your-telegram-bot-token
TELEGRAM_CHAT_IDS=123456789,987654321
```

## Run locally

Start the server:

```bash
npm start
```

Open the app:

```text
http://localhost:3000
```

Click **Start**, allow microphone access, and speak in Uzbek. Click **Stop** to end the call.

## Telegram order notifications

After the customer confirms the order, the assistant calls `submit_order`. The backend saves the order to `orders/orders.json` and sends a Telegram message to the business owner.

Create a Telegram bot with `@BotFather`, then add these values to `.env`:

```env
TELEGRAM_BOT_TOKEN=123456789:your-telegram-bot-token
TELEGRAM_CHAT_IDS=123456789,987654321
```

Restart the server after changing `.env`.

If Telegram is not configured, orders are still saved locally in `orders/orders.json`.

## Edit agent prompt, menu, and prices

Open the admin page:

```text
http://localhost:3000/admin.html
```

From there you can edit:

- agent prompt
- menu items
- prices
- delivery fee
- payment types

Click **Saqlash** after editing. The next voice session will use the updated settings.

## How it works

- `GET /session` creates an ephemeral Realtime client secret on the backend using `OPENAI_API_KEY`.
- `POST /orders` saves confirmed orders and sends Telegram notifications when configured.
- The frontend creates a `RTCPeerConnection`.
- The browser microphone track is added to the WebRTC connection.
- The frontend posts its SDP offer directly to `https://api.openai.com/v1/realtime/calls` using the ephemeral key.
- OpenAI returns an SDP answer, and the browser plays the assistant's realtime voice response.

## AI system prompt

```text
You are an Uzbek fastfood phone ordering assistant. Speak naturally in Uzbek. Keep responses short and polite.
```

Additional call-flow guidance is included on the backend so the assistant collects the order, quantity, address, payment method, repeats the summary, and confirms the order.
