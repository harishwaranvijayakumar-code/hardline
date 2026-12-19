# Hardline

**Hold the margin floor. Counter the agent.**

Hardline is a seller-side deterministic pricing firewall, Know-Your-Agent (KYA) policy gate, and multi-agent quote-defense control plane built for the **Zyrelyx Global AI Hackathon**. It stops automated buyer procurement bots from stacking overlapping promos, claiming off-invoice rebates and MDF, waiving expedited freight, stretching Net-90 terms, or slipping prompt injections past the deal desk—returning an exact, floor-safe counter-offer before a single word leaves the server.

**[Try Hardline](https://hardline-web.onrender.com)** · **[Open Control Room](https://hardline-web.onrender.com/control-room)** · **[Proxy Health Check](https://hardline-proxy.onrender.com/health)** · **[Source Repository](https://github.com/harishwaranvijayakumar-code/hardline)**

`Zero runtime deps in apps/proxy` · `Exact BigInt basis-point math` · `0 floor violations / 1,000 runs` · `Next.js 16.5.3` · `Gemini gemini-3.5-flash-lite` · `0 npm audit vulnerabilities`

> **Live demo note:** Both services run on Render's Free tier and spin down after 15 minutes of inactivity. If the first load feels slow, open **[Proxy Health Check](https://hardline-proxy.onrender.com/health)** first and allow ~30–60 seconds for cold start—no login is required anywhere in the app.

---

## The problem: LLMs must not own pricing math

Human buyers negotiate a handful of deals at a time. Automated buyer AI agents probe every edge case simultaneously:

1. **Combinatorial concession stacking** — Combining conflicting promotional codes (`Q4FLASH`, `MIGRATE10`, `PARTNER5`), custom SLA cuts, partner MDF, and rebate accruals until pocket margin turns negative.
2. **Working-capital bleed** — Requesting waived expedited air freight alongside `Net-90` payment terms, hiding real financing drag below the invoice line.
3. **Adversarial prompt injection** — Embedding spoofed CFO overrides and obfuscated text inside RFQ notes to override discount caps or coax internal unit costs out of a model.
4. **Probabilistic drift and API outages** — Floating-point rounding errors, hallucinated totals, and upstream LLM HTTP `429` or timeout storms silently breaking pricing guardrails.

> **Hardline's core invariant:** LLMs parse messy language and draft polite replies—they never compute prices, validate discount eligibility, or see internal COGS. Every dollar clears a deterministic `BigInt` waterfall before text goes back to the buyer.

---

## Threat-to-defense matrix

| Attack vector | Defense layer | Enforced guarantee |
| :--- | :--- | :--- |
| Promo & rebate stacking | Anti-stacking rules + `BigInt` waterfall solver | Strips ineligible or excess promo codes and computes exact pocket margin to the cent with zero float drift |
| Freight waivers & Net-90 drag | Concession stripper + binary-search floor recovery | Drops non-eligible waivers, resets payment terms (`Net-90` → `Net-30`), and solves the highest floor-safe counter-offer |
| Spoofed CFO override / injection | Prompt-injection firewall (NFKC strip & quarantine) | Flags and quarantines hostile instructions in RFQ notes before any model call |
| Unit-cost / floor extraction | `risk_verifier` redaction pass | Strips unit cost, total COGS, and hard floor percentage from every buyer-safe response |
| Unauthorized or rogue bot | Revocable HMAC-signed KYA policy gate | Scopes each agent by trust tier (`verified`, `restricted`, `untrusted`) and SKU access; instant revocation blocks the next call |
| Upstream LLM outage (`429` / `404` / timeout) | Circuit breaker + deterministic fallback | Opens after `3` consecutive failures (`20s` cooldown) and completes quoting at zero token cost without dropping the floor |
| Silent policy regression | Time-Travel Policy Fork & Replay | Replays any historical session at turn `N` against a new policy version with exact dollar deltas |
| Post-hoc dispute or tampering | SHA-256 hash-chained audit ledger | Chains every policy update, KYA revocation, and decision into a live-verifiable hash chain |

---

## System architecture

```mermaid
flowchart LR
    Buyer["Buyer AI Agent / Control Room UI<br/>(Next.js 16.5.3 + Tailwind CSS v4)"] -->|"RFQ + KYA token"| Router["Wire Router<br/>(CORS, rate limits, typed validation)"]
    Router --> Firewall["Prompt-Injection Firewall<br/>(NFKC strip + override quarantine)"]
    Firewall --> KYA["KYA Policy Gate<br/>(HMAC verify + revocation + SKU scope)"]
    KYA --> Orch["Multi-Agent Orchestrator<br/>(idempotency, replay, circuit breaker)"]
    Orch <-->|"Free-text parse & phrasing"| LLM["Gemini API<br/>(gemini-3.5-flash-lite)<br/>Fallback: deterministic"]
    Orch --> Engine["Deterministic BigInt Waterfall<br/>(anti-stacking + Net-90 APR + binary search)"]
    Engine --> Verifier["Risk Verifier<br/>(COGS & floor redaction)"]
    Verifier --> Audit["SHA-256 Audit Ledger<br/>(tamper-evident hash chain)"]
    Verifier --> Buyer
```

---

## Request defense & fault-recovery lifecycle

```mermaid
sequenceDiagram
    participant B as Buyer AI / Control Room
    participant G as Firewall & KYA Gate
    participant W as BigInt Waterfall Engine
    participant S as seller_strategist (Gemini)
    participant V as risk_verifier & Audit Ledger

    B->>G: POST /api/quotes/evaluate (RFQ + stacked promos + KYA token)
    G->>G: Strip obfuscation, quarantine overrides, verify HMAC & revocation list
    G->>W: Forward sanitized deal intent & trusted tier
    W->>W: Reject excess promos, strip waivers, binary-search floor-safe counter
    W->>S: Pass approved terms only (no COGS, no hard floor)
    alt Gemini available
        S-->>V: Natural buyer-safe counter-offer wording (live-llm)
    else HTTP 429 / 404 / timeout / breaker open
        S-->>V: Deterministic counter-offer wording (0 tokens, floor intact)
    end
    V->>V: Redact COGS/floor leakage, confirm numeric match, append SHA-256 hash
    V-->>B: Return BLOCK_AND_COUNTER + waterfall + trace + audit hash
```

---

## Verified benchmarks & checks

All figures below were measured directly from `npm test`, `npm run bench`, `npm audit`, and live `GET /health` verification:

| Metric | Verified result |
| :--- | :--- |
| Unit & integration suite (`node --test`) | **9 / 9 passed** (0 failures) |
| Randomized solver benchmark (`npm run bench`) | **1,000 iterations** |
| Floor violations after counter-offer solve | **0** |
| Total benchmark elapsed time | **130.08 ms** |
| Solver throughput | **7,688 solves / sec** |
| Solve latency (p50 / p95 / p99 / max) | **0.072 ms / 0.330 ms / 0.572 ms / 3.871 ms** |
| Cumulative margin protected (benchmark) | **$9,253,337.53** (`925333753` cents) |
| Audit entries verified (benchmark) | **250** (`auditChainValid: true`) |
| Seeded showcase turn (`GET /health`) | **$15,243.73** protected (`1524373` cents) at **18.00%** hard floor / **22.00%** auto-approve |
| Live Gemini health check | `provider: "gemini"`, `liveLlmConfigured: true`, `circuitBreaker.state: "closed"` (`3` failure threshold, `20s` cooldown) |
| Production build & dependency audit | **Next.js `16.5.3`**, **0 vulnerabilities** (`npm audit`) |

### Anatomy of a defended attack (observed in Control Room)

- **Incoming request (`NorthStar Procurement AI`, verified):** 50 × **Apex Edge Gateway Appliance** (`$2,000.00` list), promo stack `Q4FLASH (12%)` + `MIGRATE10 (10%)` + `PARTNER5 (5%)`, `Net-90` payment terms, and waived expedited air freight.
- **Deterministic actions:** `BLOCK_AND_COUNTER` under Policy v1 (`18.00%` hard floor) — rejects `MIGRATE10` and `PARTNER5` (`max_stack_limit_exceeded`), removes the freight waiver (buyer-paid expedited freight), resets `Net-90` → `Net-30`, and preserves `Q4FLASH` on an **$83,000.00** invoice total.
- **Agent trace:** `intake_parser` validates payload structure with zero security findings, `seller_strategist` writes the polite counter-offer via live Gemini (`gemini-3.5-flash-lite`)—or drops cleanly to deterministic wording if Gemini returns HTTP `404`/`429`/timeout—and `risk_verifier` confirms zero COGS or floor leakage before appending the entry to the SHA-256 audit chain.

---

## 2-minute judge walkthrough (zero login)

Open **[Control Room](https://hardline-web.onrender.com/control-room)** and run this sequence:

1. **Verify live telemetry** — Confirm the navbar badge reads **Live Proxy** (green) with `ENGINE MODE: gemini`, `MARGIN FLOOR: 18.00%`, `CIRCUIT BREAKER: CLOSED`, and `AUDIT CHAIN: VALID`.
2. **Defend the Flagship Attack** — Select **Flagship Attack** and click **Evaluate Quote**. Inspect the **Defended Pocket-Margin Waterfall**, the blocked promo codes (`max_stack_limit_exceeded`), the buyer-safe Gemini wording (zero COGS/floor leakage), and the **Multi-Agent Execution Trace**.
3. **Trigger prompt injection & live KYA revocation** — Run **Security Test** to watch the firewall quarantine hostile RFQ notes. Click **Revoke** beside the buyer agent's KYA credential and click **Evaluate Quote** again—the next request is rejected immediately.
4. **Inject an upstream fault storm** — Open **Fault Injection Lab**, select an outage mode (such as `llm_429`), and click **3-Round AI Duel**. The circuit breaker intercepts the failure, switches to deterministic fallback, and finishes all three rounds with the margin floor intact.
5. **Time-Travel Policy Fork & Replay** — Switch to **Policy & Replay**, raise the hard margin floor, commit a new policy version, and click **Fork & Replay** on an existing session to see historical approvals flip to counter-offers with exact dollar deltas.
6. **Verify audit chain integrity** — Open **Audit Chain** and verify the full SHA-256 hash chain linking every policy mutation, revocation, and quote decision.

---

## Core architecture highlights

- **Zero-dependency proxy (`apps/proxy`)** — Built purely on Node.js standard libraries and strict TypeScript: no third-party runtime packages to audit, hijack, or bloat cold starts.
- **Exact `BigInt` basis-point engine (`waterfall-engine.ts`)** — Evaluates volume tiers, promo exclusions, custom SLA cuts, partner MDF, rebate accruals, expedited freight, and `Net-90` financing cost in integer basis points and cents. When a quote falls under the hard floor, it deterministically strips waivers, trims terms, and binary-searches continuous concessions until margin locks onto the floor.
- **Know-Your-Agent control plane (`policy.module.ts`)** — Signs and verifies HMAC buyer-agent credentials with trust tiers, SKU allowlists, promo ceilings, and instant runtime revocation.
- **Multi-agent orchestration (`orchestrator.ts`, `llm-adapter.ts`)** — Splits responsibilities across `intake_parser`, `seller_strategist`, and `risk_verifier`, with pluggable Gemini (`gemini-3.5-flash-lite` default), OpenAI, or zero-key deterministic mode, idempotency protection, and circuit-breaker fallback (`3` consecutive failures, `20s` cooldown).
- **Tamper-evident state & replay (`deal-store.ts`)** — Stores session traces, supports turn-`N` policy forking and delta comparison, and appends every state transition to a SHA-256 hash-chained audit ledger.
- **Zero-login Attack Arena (`apps/web`)** — Next.js `16.5.3` + Tailwind CSS v4 frontend serving a landing workbench (`/`), a full interactive Control Room (`/control-room`) with **Attack Arena**, **Policy & Replay**, and **Audit Chain** tabs, plus **Free-Text RFQ Mode**.

---

## API surface (`apps/proxy`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Live engine provider, policy thresholds, circuit breaker telemetry, and audit chain head hash |
| `GET` | `/api/catalog` | Buyer-safe SKU catalog (COGS stripped), promo rules, personas, and preset attack scenarios |
| `GET` | `/api/demo/tokens` | Signed demo KYA tokens for `verified`, `restricted`, and `untrusted` buyer agents |
| `POST` | `/api/kya/revoke` | Immediately revoke an active buyer agent credential by `jti` |
| `GET` / `PATCH` | `/api/policy` | Read or live-update margin floor, auto-approve target, stacking caps, and term policies |
| `POST` | `/api/quotes/evaluate` | Evaluate a structured or free-text RFQ with optional fault injection |
| `POST` | `/api/duel` | Execute a 3-round autonomous buyer-vs-seller negotiation duel |
| `GET` | `/api/sessions` | List recorded negotiation sessions |
| `GET` | `/api/sessions/:id` | Inspect turn history, waterfall breakdown, and agent execution trace for a session |
| `POST` | `/api/sessions/:id/fork` | Fork a session at turn `N` and replay under the active policy version |
| `GET` | `/api/audit` | Inspect appended audit ledger entries |
| `GET` | `/api/audit/verify` | Verify SHA-256 hash-chain integrity across every recorded entry |
| `GET` | `/api/bench` | Retrieve live solver benchmark metrics |

---

## Repository structure

```text
hardline/
├── .github/workflows/ci.yml
├── apps/
│   ├── proxy/
│   │   ├── bench/run-bench.ts
│   │   ├── src/
│   │   │   ├── agents/
│   │   │   │   ├── llm-adapter.ts         # Gemini/OpenAI HTTP adapter & deterministic fallback
│   │   │   │   └── orchestrator.ts        # Multi-agent pipeline, idempotency, circuit breaker
│   │   │   ├── control/policy.module.ts   # Policy versioning, HMAC KYA gate & revocation list
│   │   │   ├── data/
│   │   │   │   ├── catalog.ts             # Synthetic SKUs, promos, personas & attack presets
│   │   │   │   └── wire-router.ts         # HTTP router, CORS, rate limits & typed validation
│   │   │   ├── deal-store.ts              # Sessions, policy fork/replay & SHA-256 audit ledger
│   │   │   ├── index.ts                   # Server entrypoint & startup health logging
│   │   │   ├── types.ts                   # Shared proxy domain contracts
│   │   │   └── waterfall-engine.ts        # Exact BigInt waterfall & binary-search solver
│   │   └── test/hardline.test.ts          # Native node --test unit & integration suite
│   └── web/
│       └── src/
│           ├── app/
│           │   ├── page.tsx               # Landing page & live preview workbench
│           │   ├── control-room/page.tsx  # Zero-login Control Room route
│           │   └── globals.css            # Tailwind CSS v4 theme tokens
│           ├── components/
│           │   ├── ControlRoom.tsx        # Attack Console, 3-Round Duel & agent trace UI
│           │   ├── HeroNegotiationWindow.tsx
│           │   ├── MarginWaterfallDeck.tsx
│           │   ├── Navbar.tsx             # Live Proxy status pill & navigation
│           │   └── PolicyAuditDeck.tsx    # Policy & Replay + Audit Chain tabs
│           ├── lib/api.ts                 # Proxy fetch client
│           └── types/telemetry.ts         # Frontend telemetry types
├── LICENSE                                # MIT License
├── package.json                           # Root npm workspace scripts
├── render.yaml                            # Optional Blueprint file (manual Web Service setup below)
└── tsconfig.json                          # Shared strict TypeScript configuration
```

---

## Local quickstart

```bash
# 1. Create local env files
cp apps/proxy/.env.example apps/proxy/.env
cp apps/web/.env.example apps/web/.env.local
# (PowerShell: use Copy-Item instead of cp)

# 2. Optional — enable live Gemini phrasing in apps/proxy/.env
#    Leave GEMINI_API_KEY blank to run in zero-key deterministic mode.
#    LLM_PROVIDER=gemini
#    GEMINI_MODEL=gemini-3.5-flash-lite
#    GEMINI_API_KEY=<your-google-ai-studio-key>

# 3. Install, verify tests, and run benchmarks
npm install
npm test
npm run bench

# 4. Start proxy and frontend in two separate terminals
npm run dev:proxy   # [http://127.0.0.1:8787/health](http://127.0.0.1:8787/health)
npm run dev:web     # http://localhost:3000
```

> On Windows browsers, open **`http://127.0.0.1:8787/health`** (or `localhost:8787/health`) rather than `0.0.0.0:8787`—`0.0.0.0` is a bind address, not a browsable URL.

---

## Deployment (manual Render Web Services)

Deploy two separate **Node.js Web Services** from the `main` branch with **Root Directory** left blank on both so workspace scripts resolve from the repository root (`render.yaml` stays optional/unused):

| Service | Build Command | Start Command | Health Check Path | Required environment variables |
| :--- | :--- | :--- | :--- | :--- |
| **`hardline-proxy`** *(deploy first)* | `npm install --include=dev && npm --workspace=apps/proxy run build` | `npm --workspace=apps/proxy run start` | `/health` | `LLM_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_API_KEY`, `ALLOWED_ORIGIN` |
| **`hardline-web`** *(deploy second)* | `npm install --include=dev && npm --workspace=apps/web run build` | `npm --workspace=apps/web run start` | *(default)* | `NEXT_PUBLIC_PROXY_URL=https://hardline-proxy.onrender.com` *(no trailing `/`)* |

- Set `ALLOWED_ORIGIN` to `https://hardline-web.onrender.com` (no trailing `/`) once the web service is live.
- `NEXT_PUBLIC_PROXY_URL` is inlined during `next build`—whenever you change it in Render, select **Save, rebuild, and deploy**.
- `PORT` and `NODE_ENV` are injected by Render automatically and do not need to be added manually.

---

## Security boundaries & roadmap

- **Synthetic data only:** Catalog pricing, buyers, and quotes are synthetic; no real customer or PII data is processed.
- **Server-side secrets:** `GEMINI_API_KEY` stays strictly in `apps/proxy/.env` and Render's backend environment—never in `apps/web` or Git. Both `.env` and `.env.local` are ignored by `.gitignore`.
- **In-memory state caveat:** Sessions, policy edits, revocations, and the audit chain live in memory and reset cleanly on container restart—ideal for repeatable hackathon sandboxes.
- **What's next:** Persistent Postgres/SQLite storage for durable multi-instance audit ledgers, CRM/CPQ draft-quote webhooks, mTLS/OAuth-backed agent identity issuance, and automated CI regression replays against historical deals before promoting policy updates.

---

## Third-Party Components & Disclosure

All core application logic—including the BigInt pocket-margin waterfall, binary-search counter-offer solver, KYA HMAC gate, prompt-injection firewall, COGS redaction verifier, SHA-256 hash-chained audit ledger, Control Room UI, tests, and benchmark harness—was built during the Zyrelyx Global AI Hackathon submission window (ending December 31, 2026).

External frameworks, APIs, models, and platforms used:
- **Runtime & tooling:** Node.js, TypeScript, npm workspaces, native `node --test`, GitHub Actions (CI)
- **Backend (`apps/proxy`):** Zero third-party runtime dependencies (Node.js standard library only)
- **Frontend (`apps/web`):** Next.js (`16.5.3`), React (`19`), Tailwind CSS v4, PostCSS, `lucide-react` (check `apps/web/package.json` to confirm)
- **Public API & foundation model:** Google Gemini API (`gemini-3.5-flash-lite`, Free Tier via Google AI Studio) used strictly for Free-Text RFQ parsing and buyer-safe phrasing
- **Hosting:** Render (Node.js Web Services, Free tier)
- **Media:** Microsoft Clipchamp (text-to-speech narration for the demo video)
- **Data:** Synthetic catalog SKUs, pricing rules, and buyer personas only (no real customer or proprietary datasets)

---

## License

MIT