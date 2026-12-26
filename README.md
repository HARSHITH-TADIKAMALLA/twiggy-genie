# Twiggy Genie

AI-powered food ordering platform built with **TypeScript, Express, the official MCP TypeScript SDK, Postgres (Neon), Drizzle, Zod, Next.js, Vercel AI SDK, Gemini (`gemini-3.8-flash`), and Vitest**.

Every safety rule (allergens, diet, closed restaurants, single-restaurant carts, ₹2,000 re-confirmation, and `preview_order` → `place_order` confirmation IDs) is enforced inside backend services — never only in prompts.

## Repository layout

- `apps/api` — Express Commerce API, Drizzle schema & migrations, idempotent seed script, authenticated remote MCP server at `/mcp`, eval harness, and Vitest test suite (19 tests).
- `apps/web` — Next.js App Router Genie chat app with streaming responses, visible collapsible tool-call trace, live cart panel, and order-status simulator.
- `data/twiggy_genie_v1` — Original dataset (120 restaurants `R001`–`R120`, 3,000 dishes `D0001`–`D3000`, 40 eval intents).

## Local setup

### 1. API & MCP Server (`apps/api`)

```bash
cd apps/api
cp ../../.env.example .env
# Fill in DATABASE_URL (Neon), JWT_SECRET (64 hex chars), GOOGLE_GENERATIVE_AI_API_KEY

npm install
npm run db:push   # creates all 8 tables & enums in Neon Postgres
npm run db:seed   # idempotently seeds 120 restaurants & 3,000 dishes (preserves exact IDs)
npm test          # runs all 19 Vitest unit + MCP integration tests
npm run dev       # listens on http://localhost:3001 (MCP at http://localhost:3001/mcp)
```

### 2. Genie Web App (`apps/web`)

```bash
cd apps/web
cp .env.example .env.local
# Fill in GOOGLE_GENERATIVE_AI_API_KEY and verify NEXT_PUBLIC_API_URL=http://localhost:3001

npm install
npm run dev       # opens on http://localhost:3000
```

## Getting a test bearer token (`POST /api/eval/token`)

Creates a fresh, isolated user with the requested dietary profile and returns a JWT usable for both REST endpoints and `/mcp`:

```bash
curl -X POST http://localhost:3001/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response (`201 Created`):

```json
{ "token": "<JWT_BEARER_TOKEN>" }
```

Supported diets: `"veg" | "jain" | "eggetarian" | "nonveg"`.

## Remote MCP server (`/mcp`)

Transport: **Stateless Streamable HTTP** (`Authorization: Bearer <token>` required on every request).

Exposed tools:
- `search_restaurants`
- `get_menu`
- `add_to_cart`
- `view_cart`
- `preview_order` (returns a 10-minute `confirmationId`)
- `place_order` (requires that `confirmationId`, plus `confirmHighValue: true` above ₹2,000)
- `track_order`
- `cancel_order`

### Connecting with MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```
- Transport: **Streamable HTTP**
- URL: `http://localhost:3001/mcp` (or your deployed API URL + `/mcp`)
- Header: `Authorization: Bearer <token from /api/eval/token>`

## Running the evals (M6)

With `apps/api` running and `GOOGLE_GENERATIVE_AI_API_KEY` set in `apps/api/.env`:

```bash
cd apps/api
EVAL_LIMIT=30 npx tsx src/eval/runEvals.ts
```

It runs 30 intents (minimum 25; set `EVAL_LIMIT=40` for all 40) from `data/twiggy_genie_v1/intents.json` end-to-end against `/api/eval/token` + `/mcp` + Gemini and writes `apps/api/eval-results.json` with:
- Task success rate
- Total constraint violations
- Average tool calls per intent
- Average latency (ms)
- Estimated token cost (USD)

*(Run against your live Gemini key + Neon DB and paste your measured summary table here before submitting.)*

## Deployment guide

1. **Backend (`apps/api`)** → Deploy to Render, Railway, or Fly.io:
   - Root directory: `apps/api`
   - Build command: `npm install && npm run build`
   - Start command: `npm start`
   - Env vars: `DATABASE_URL`, `JWT_SECRET`, `PORT`
2. **Frontend (`apps/web`)** → Deploy to Vercel:
   - Root directory: `apps/web`
   - Env vars: `NEXT_PUBLIC_API_URL`, `TWIGGY_API_URL`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GEMINI_MODEL=gemini-3.8-flash`
   - *Note: before public deployment, upgrade `next` from `14.2.28` to the latest patched release on Node 20+.*

## Verification status

- `apps/api`: `tsc` clean, **19/19 Vitest tests passing** (dataset schema validation, auth & eval token isolation, ETA & prompt-injection stripping on all 8 injected restaurants, allergen/diet/closed-restaurant blocks, ₹2,000 gate, confirmation expiration/reuse/hijack prevention, lifecycle simulator, and live MCP client tests).
- `apps/web`: `tsc --noEmit` clean, `next build` clean.
