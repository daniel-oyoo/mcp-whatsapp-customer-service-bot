![WhatsApp AI Customer Service Bot Architecture](architecture/flow-diagram.jpeg)

# WhatsApp AI Customer Service Bot (Docs-First + MCP-Ready)

A modular Node.js WhatsApp customer service bot built around a **Docs-First, AI-Second** architecture. Instead of letting an LLM guess prices, policies, or turnaround times, the bot checks structured business data (`prices.json`, `faqs.json`, `services.json`) first, uses an LLM only as a fallback, guides customers through a step-by-step order flow, enforces safety and pricing guardrails, and hands off cleanly to a human when needed.

---

## Table of Contents

- [Core Concept](#core-concept)
- [Architecture & Project Structure](#architecture--project-structure)
- [How to Adapt It for Any Business](#how-to-adapt-it-for-any-business)
- [Example Implementation: Tech Core Hub](#example-implementation-tech-core-hub)
- [Quick Start (Windows / Node.js)](#quick-start-windows--nodejs)
- [Environment Configuration](#environment-configuration)
- [Testing](#testing)
- [Scaling to Production / Cloud API](#scaling-to-production--cloud-api)

---

## Core Concept

Most basic AI chatbots fail in customer support because they invent prices, make unrealistic promises, or ramble when a user just wants a menu or a human agent. This architecture separates **truth data**, **guardrails**, **orchestration**, and **action tools**:

1. **Docs First, AI Second:** Menu commands, price lookups, and FAQ matches are resolved directly from local JSON files before calling an LLM.
2. **Guided Order Capture:** Instead of dumping unstructured inquiries into a chat, the bot collects required fields step by step and saves orders for follow-up.
3. **Strict Guardrails:** Blocks requests for sensitive credentials (passwords, PINs, seed phrases), avoids unapproved guarantees or invented prices, and keeps replies concise.
4. **Human-in-the-Loop Handover:** Immediately pauses bot replies and alerts the business owner when a customer asks for a human/agent, asks for a refund, sounds frustrated, or hits confusion repeatedly.
5. **Layered / MCP-Friendly Layout:** Separates transport (`api/`, `client/`), business rules (`design/`, `assets/`), state/routing (`model/`), and callable actions (`tools/`) so functions can be tested in isolation under `mcp/tests/` or exposed as MCP tools.

---

## Architecture & Project Structure

```text
whatsapp-cs-bot/
├── api/
│   └── bot.js                    # WhatsApp transport entrypoint & message event listener
├── assets/
│   ├── prices.json               # Authoritative service/product prices & delivery estimates
│   ├── faqs.json                 # Frequently asked questions & keyword triggers
│   └── services.json             # Business info, main menu text, and order-flow prompts
├── client/
│   └── llmClient.js              # Fallback LLM client (OpenAI-compatible / Grok API)
├── design/
│   ├── systemPrompt.js           # System prompt defining tone, rules, and boundaries
│   └── guardrails.js             # Sensitive-data filters, handoff triggers, and output checks
├── model/
│   ├── orchestrator.js           # Session state, menu/order routing, docs-first + AI fallback
│   └── orders.json               # Saved customer orders awaiting quote/fulfillment
├── tools/
│   ├── knowledgeTool.js          # Price formatting, price lookup, and FAQ matching
│   ├── orderTool.js              # Order saving and owner notification formatting
│   └── handoffTool.js            # Human escalation and per-user bot pause logic
├── mcp/
│   └── tests/
│       ├── api/                  # Transport/webhook tests
│       ├── assets/               # Data/fixture validation tests
│       ├── client/               # External client tests
│       ├── design/               # Guardrail & prompt tests
│       ├── model/
│       │   └── orchestrator.test.js
│       └── tools/                # Tool unit & MCP tests
├── .env.example
├── .gitignore
└── package.json

```

---

## How to Adapt It for Any Business

To configure this bot for a new business or client, collect seven core inputs and map them to the codebase:

1. **Business Profile:** Name, tagline, target audience, operating hours, location/coverage, and tone (`assets/services.json`, `design/systemPrompt.js`).
2. **Price List & Turnaround:** Exact starting prices, delivery windows, surcharges (such as rush/urgent fees), and a fallback response when a price isn't listed (`assets/prices.json`).
3. **Top FAQs:** Common customer questions around ordering, payment methods, timelines, refunds/safety, and policies (`assets/faqs.json`).
4. **Menu & Order Steps:** Main menu options and the exact sequence of details required to log an order or inquiry (`assets/services.json`).
5. **Payment & Deposit Rules:** How customers pay (e.g., mobile money, bank transfer, card, crypto) and when deposits or balances are due (`assets/faqs.json`, `design/systemPrompt.js`).
6. **Escalation Contact:** The owner/agent WhatsApp number or ID that receives order alerts and human handoffs (`.env` -> `OWNER_WHATSAPP_ID`).
7. **Bot WhatsApp Number & Fallback LLM:** The WhatsApp account used to link the bot, plus an optional LLM API key for unmatched questions (`.env`).

---

## Example Implementation: Tech Core Hub

Here is how **Tech Core Hub** (*"We Build. We Debug. We Fix."*, based in Nairobi, Kenya and serving students and small businesses across Kenya, Nigeria, and online worldwide) uses this exact structure:

* **Hours & Payment Model:** Support hours are 8:00 AM – 10:00 PM EAT (bot active 24/7), with a 50% deposit before work starts and 50% after demo (M-Pesa for Kenya; USDT on TRC20, Wise, or PayPal for Nigeria and international clients).
* **Language & Tone:** Friendly, simple English with minimal jargon (max ~3 sentences + at most 1 question), adapting to the customer's language (English default, plus Swahili, Sheng, or Pidgin when used).
* **Fallback Price Rule:** If a requested service or price is not in `assets/prices.json`, the bot replies: *"Let me check with the team for exact price."*

### Sample Service Table (`assets/prices.json`)

| Service | Starting Price | Delivery |
| --- | --- | --- |
| Debug / Fix Code | $5 / Ksh 650 | Same day |
| Assignment | $15 / Ksh 1,950 | 1–3 days |
| Small Project | $50 / Ksh 6,500 | 3–7 days |
| Full System / Final Year Project | $150 / Ksh 19,500 | 1–4 weeks |
| Project Proposal | $20 / Ksh 2,600 | 1–2 days |
| PDFs / Notes / Past Papers | $3 / Ksh 400 | Instant |
| WhatsApp AI Bot - Basic | $50 / Ksh 6,500 | 1 day |
| WhatsApp AI Bot - Pro | $100 / Ksh 13,000 | 1–2 days |
| WhatsApp AI Bot - Premium + Hosting | $150 + $15/month | 2 days |
| **Urgent Work** | **+50% extra** | **Priority** |

### Sample Customer & Order Flow (`assets/services.json`)

* **Main Menu (`Hi` / `Hello` / `Menu` / `Start`):** Presents options `1` (Prices), `2` (Order / Fix My Code), `3` (Project Proposal), `4` (WhatsApp Bot Service), and `5` (Talk to Human).
* **5-Step Order Capture:** Collects **1. Name**, **2. Service needed**, **3. Details / Screenshot**, **4. Deadline**, and **5. Budget**, saves the order to `model/orders.json`, notifies `OWNER_WHATSAPP_ID`, and confirms:
> *"Thanks [Name]. I've saved your order. A human will send your exact quote in 10 mins. Pay 50% to start."*



---

## Quick Start (Windows / Node.js)

1. **Create the directory structure (PowerShell):**
```powershell
$root = "$HOME\Desktop\whatsapp-cs-bot"
$dirs = @(
  "api", "assets", "client", "design", "model", "tools",
  "mcp\tests\api", "mcp\tests\assets", "mcp\tests\client",
  "mcp\tests\design", "mcp\tests\model", "mcp\tests\tools"
)
$dirs | ForEach-Object { New-Item -ItemType Directory -Force -Path "$root\$_" | Out-Null }
Set-Location $root
npm init -y

```
See the step-by-step [How to Link the Bot to Your WhatsApp Account](guide/how-to-link-bot-to-wa-account.md) guide for scanning the QR code and verifying the connection.

2. **Install dependencies:**
```powershell
npm install

```


3. **Configure `.env`:**
Copy `.env.example` to `.env` and set your owner number and optional LLM credentials.
4. **Run the bot:**
```powershell
npm start

```


Scan the QR code displayed in the terminal using **WhatsApp -> Linked Devices -> Link a Device**.

---

## Environment Configuration

Create a `.env` file in the project root:

```env
OWNER_WHATSAPP_ID=2547XXXXXXXX
LLM_API_KEY=your_grok_or_openai_api_key
LLM_BASE_URL=[https://api.x.ai/v1](https://api.x.ai/v1)
LLM_MODEL=grok-3-mini

```

* `OWNER_WHATSAPP_ID`: Recipient WhatsApp number (with country code, no `+`) or chat ID for new orders and human handoffs.
* `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`: Optional fallback model settings used only when a message is not matched by menus, prices, or FAQs.

---

## Testing

Run unit and flow tests under `mcp/tests`:

```powershell
npm test

```

---

## Scaling to Production / Cloud API

When moving from a single-instance prototype (`whatsapp-web.js` + JSON files) to multi-client or high-volume production:

* Replace the browser-based WhatsApp client in `api/bot.js` with the **official WhatsApp Cloud API** webhook and delivery endpoints.
* Move session state and `model/orders.json` into a persistent database (such as PostgreSQL, MongoDB, or Redis) with an owner dashboard.
* Add vector search (RAG) for larger document libraries, PII scrubbing, rate limiting, and structured observability/logging.
* Expose `tools/` via a Model Context Protocol (MCP) server so external agents or orchestration clients can invoke pricing, order creation, and handoff tools directly.

```
