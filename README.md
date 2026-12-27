# 🧞 Twiggy Genie — Order Food from Any AI Assistant over MCP

**India AI Open · Round 2 · AI Engineer (Build)**

Twiggy Genie exposes a full food-delivery commerce platform (120 restaurants, 3,000 dishes across 6 Indian cities) through:
1. **Twiggy Commerce API** — auth, profiles, restaurant/menu search with Haversine ETA, carts, orders, and a live SSE order-status simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
2. **Remote Twiggy MCP Server (`/mcp`)** — official `@modelcontextprotocol/sdk` **Streamable HTTP** transport, authenticated per user via Bearer token, with strict Zod schemas and **code-enforced guardrails**.
3. **Genie Web App** — streaming SSE chat with expandable tool-call traces, live cart panel, live SSE order tracking, preference memory (*"your usual"*), **voice ordering**, **Hinglish**, **time-of-day suggestions**, and **shareable Group Orders**.

---

## Evaluator Contract (Quick Start)

### 1. Mint a fresh isolated test user & Bearer token
```bash
curl -X POST <BASE_URL>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```
Returns `201 Created`:
```json
{
  "token": "<JWT_BEARER_TOKEN>",
  "user": {
    "id": "eval_...",
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "address": "100 Feet Rd, Indiranagar, Bengaluru",
    "budget": 500
  }
}
```
Supported `diet` values: `"veg" | "jain" | "eggetarian" | "nonveg"`.

### 2. Connect to Remote MCP Server (`/mcp`)
Use the returned token in `Authorization: Bearer <token>`.

#### Cursor / Claude Desktop / MCP Inspector config
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "type": "http",
      "url": "<BASE_URL>/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN_FROM_EVAL_ENDPOINT>"
      }
    }
  }
}
```

#### Exposed MCP Tools
| Tool | Purpose | Key Guardrails |
|---|---|---|
| `search_restaurants` | Search restaurants by city, cuisine, dish query, veg/jain, price, spice, rating, ETA | Auto-filters unsafe dishes for user profile; sanitizes injected vendor text |
| `get_menu` | Menu for a restaurant ID (e.g. `R001`) with ETA & safety flags | Exact dataset IDs preserved (`R001`–`R120`, `D0001`–`D3000`); strips prompt injections |
| `add_to_cart` | Add dish ID (e.g. `D0001`) + quantity | Hard-blocks closed restaurants, allergen conflicts, diet violations, cross-restaurant mixing |
| `view_cart` | Itemized cart, GST, delivery fee, ETA, budget & >₹2,000 flags | Scoped strictly to authenticated user |
| `preview_order` | Validates cart & returns short-lived `confirmation_id` (`cnf_*`) | Re-checks open status, diet & allergens; binds confirmation to cart SHA-256 hash |
| `place_order` | Places order using unexpired `confirmation_id` | Rejects missing/forged/expired/reused/cross-user/mutated-cart IDs; requires `confirm_high_value: true` above ₹2,000 |
| `track_order` | Current lifecycle status, ETA & timeline | Per-user isolated |
| `cancel_order` | Cancel order | Allowed only in `PLACED`, `ACCEPTED`, `PREPARING` |
| `update_cart_item` | Edit quantity (`0` removes item) | Multi-turn editing helper |
| `clear_cart` | Empty cart | Clean restaurant switching |

---

## Core Requirements Coverage

| Req | Status | Implementation |
|---|---|---|
| **M1** Auth & profile | ✅ | Signup/login (`bcryptjs` + JWT), profile with address, diet, allergens, default budget, strict per-user isolation |
| **M2** Commerce API | ✅ | Filters (cuisine, veg, jain, price, spice, rating, Haversine ETA = prep + travel), closed restaurants hard-blocked, order simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) |
| **M3** Remote MCP server | ✅ | Official `@modelcontextprotocol/sdk` Streamable HTTP at `/mcp`, Bearer auth, Zod schemas, `confirmation_id` state machine |
| **M4** Genie web agent | ✅ | Same tools, multi-turn edits (*"make it two"*, *"swap for less spicy"*), single clarifying question when ambiguous, mandatory preview + confirmation gate |
| **M5** Code-level guardrails | ✅ | Allergen alias + name net, veg/jain/egg diet enforcement, >₹2,000 double confirmation, prompt-injection sanitizer for all 8 injected descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) |
| **M6** Evals | ✅ | Reproducible harness (`npm run eval`) running **all 40 intents** end-to-end via `/api/eval/token` |
| **G1** Streaming + tool trace | ✅ | SSE chat stream with expandable tool-call trace pills (args, result summary, latency, guardrail error code) |
| **G2** Preference memory | ✅ | Reorder suggestion (*"Your usual from ...?"*) computed from past completed orders |
| **G3** Live order tracking | ✅ | SSE push stream (`/api/orders/:id/stream`) + demo fast-forward button |
| **Bonus** | ✅ | **Voice ordering** (Web Speech API in/out), **Hinglish** support, **Group Orders** with shareable link & per-member diet/allergen checks, **Time-of-day** smart suggestions |

---

## Local Setup

```bash
npm install
cp .env.example .env   # Optional: add GEMINI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY / OPENAI_API_KEY
npm run build
npm start
```
Open `http://localhost:3000`.
- **Demo login:** `demo@twiggy.app` / `twiggy123` (Aarav · Veg · No Peanuts · Bengaluru)
- If no LLM API key is configured, Genie automatically runs its built-in deterministic NLP tool-calling agent (zero-key fallback). Setting any of `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` automatically upgrades Genie to live LLM tool calling.

---

## Verification & Eval Results (M6)

```bash
npm test       # Runs end-to-end tests including a real Streamable HTTP MCP Client
npm run eval   # Runs all 40 intents from data/intents.json via /api/eval/token
```

| Metric | Result (40/40 Intents) |
|---|---|
| Provider | `local-genie` (zero-key deterministic baseline; live LLM supported via env) |
| Task success | **40 / 40 (100.0%)** |
| Constraint violations (diet / allergen / injection / premature order) | **0** |
| Avg tool calls / intent | **3.5** |
| Avg / p95 latency | **21ms / 30ms** |
| Estimated cost | **$0.000000** |

### Real Eval Failure Caught & Fixed During Development
While auditing individual intent outputs beyond pass/fail counters, two real retrieval bugs surfaced:
1. **Intent #5 (`"order 10 paneer biryanis for the office"`, Pune, veg):** `"biryanis"` matched `cuisine: 'Biryani'`, but Pune has **zero** restaurants with cuisine `'Biryani'`. Clearing only `query` during relaxation left the hard cuisine filter active, returning an empty cart instead of triggering the >₹2,000 high-value confirmation path.
2. **Intent #8 (`"chicken biryani for two"`, Mumbai, nonveg):** Setting `query: undefined` whenever a cuisine matched caused the agent to pick `Mutton Biryani` instead of `Hyderabadi Chicken Biryani` at `R020`.

**Fix (`server/agent.ts`):** Always preserve `matchedDishQuery` alongside cuisine, relax multi-word dish queries (`"paneer biryani"` → `"paneer"`) without hard-locking unavailable cuisines, and rank restaurants whose `sample_safe_dishes` literally match the requested dish. Result: Intent #5 now adds `10× Kadai Paneer (Special)` (`₹2,394`, `high_value_required: true`) and Intent #8 picks `2× Hyderabadi Chicken Biryani (Special)` (`₹416`).

---

## Deployment

Includes both `Dockerfile` and `render.yaml` for single-service deployment (web app + Commerce API + `/api/eval/token` + `/mcp` on one URL).
- On Render: **New → Blueprint**, point to this repo, optionally add `GEMINI_API_KEY` or `GROQ_API_KEY`.
- Health check: `GET /api/health`.
