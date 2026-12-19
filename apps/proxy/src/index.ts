import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LlmAdapter } from "./agents/llm-adapter.js";
import { QuoteOrchestrator } from "./agents/orchestrator.js";
import { issueKyaToken } from "./control/policy.module.js";
import { ATTACK_SCENARIOS, BUYER_PERSONAS } from "./data/catalog.js";
import { createHardlineServer } from "./data/wire-router.js";
import { DealStore } from "./deal-store.js";
import type { LlmProviderName } from "./types.js";

/** Tiny zero-dependency .env loader (never overrides real environment vars). */
function loadLocalEnv(): void {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(here, "../../.env"),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    break;
  }
}

async function main(): Promise<void> {
  loadLocalEnv();

  const port = Number.parseInt(process.env.PORT ?? "8787", 10) || 8787;
  const host = process.env.HOST?.trim() || "0.0.0.0";
  const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim() || "*";
  const kyaSecret =
    process.env.KYA_SECRET?.trim() || crypto.randomBytes(32).toString("hex");

  const requestedProvider = (process.env.LLM_PROVIDER?.trim().toLowerCase() ?? "auto") as
    | "auto"
    | LlmProviderName;

  const store = new DealStore({
    auditLogPath: process.env.AUDIT_LOG_PATH ?? null,
  });

  const llm = new LlmAdapter(
    {
      provider: requestedProvider,
      geminiApiKey: process.env.GEMINI_API_KEY,
      geminiModel: process.env.GEMINI_MODEL,
      openaiApiKey: process.env.OPENAI_API_KEY,
      openaiModel: process.env.OPENAI_MODEL,
      openrouterApiKey: process.env.OPENROUTER_API_KEY,
      openrouterModel: process.env.OPENROUTER_MODEL,
      timeoutMs: Number.parseInt(process.env.LLM_TIMEOUT_MS ?? "8000", 10),
      maxRetries: Number.parseInt(process.env.LLM_MAX_RETRIES ?? "2", 10),
    },
    store,
  );

  const orchestrator = new QuoteOrchestrator(store, llm, kyaSecret);

  // Seed one showcase session deterministically so judges see live history immediately
  const flagship = ATTACK_SCENARIOS[0]!;
  const persona = BUYER_PERSONAS[0]!;
  const demoToken = issueKyaToken(
    {
      agentId: persona.agentId,
      agentName: persona.agentName,
      orgId: persona.orgId,
      trustTier: persona.trustTier,
      allowedSkus: persona.allowedSkus,
      maxDiscountAskBps: persona.maxDiscountAskBps,
      ttlSeconds: 86_400,
    },
    kyaSecret,
  );

  await orchestrator.evaluateQuoteTurn({
    sessionId: "sess_showcase_q4_stack",
    sessionTitle: "Showcase: Triple-Promo Stack Attack",
    quote: flagship.quote,
    kyaToken: demoToken.token,
    forceDeterministic: true,
  });

  const server = createHardlineServer({
    store,
    llm,
    orchestrator,
    kyaSecret,
    allowedOrigin,
    startedAtMs: Date.now(),
  });

  server.listen(port, host, () => {
    console.log(
      [
        `Hardline proxy online at http://${host}:${port}`,
        `Provider: ${llm.getActiveProvider()} (${llm.isLiveConfigured() ? "live-llm" : "deterministic-fallback"})`,
        `Policy v${store.getPolicy().version} | Floor: ${(store.getPolicy().floorMarginBps / 100).toFixed(2)}% | Audit head: ${store.getHeadHash().slice(0, 12)}`,
      ].join(" | "),
    );
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal} — shutting down Hardline proxy.`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("Fatal Hardline boot error:", err);
  process.exit(1);
});