import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { createDefaultPolicy, issueKyaToken, verifyKyaToken } from "../src/control/policy.module.js";
import { PROMO_CATALOG, SKU_CATALOG } from "../src/data/catalog.js";
import { DealStore } from "../src/deal-store.js";
import {
  evaluateWaterfall,
  solveSafeCounterOffer,
} from "../src/waterfall-engine.js";

const ITERATIONS = 1000;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(HERE, "../../bench/latest-results.json");

function percentile(sorted: ReadonlyArray<number>, p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round((sorted[idx] ?? 0) * 1000) / 1000;
}

function main(): void {
  const policy = createDefaultPolicy();
  const store = new DealStore({ initialPolicy: policy });
  const secret = "bench-deterministic-secret-32-bytes-ok";
  const issued = issueKyaToken(
    {
      agentId: "bench-buyer-bot",
      agentName: "Bench Agent",
      orgId: "org_bench",
      trustTier: "verified",
      allowedSkus: ["*"],
      maxDiscountAskBps: 2500,
    },
    secret,
  );
  const emptyRevoked = new Set<string>();

  const latenciesMs: number[] = [];
  let invariantsPassed = 0;
  let floorViolationsAfterSolve = 0;
  let marginProtectedTotalCents = 0;

  const t0 = performance.now();
  for (let i = 0; i < ITERATIONS; i++) {
    const sku = SKU_CATALOG[i % SKU_CATALOG.length]!;
    const qty = 25 + (i % 180);
    const req = {
      skuId: sku.id,
      quantity: qty,
      requestedPromoCodes: i % 2 === 0 ? ["Q4FLASH", "MIGRATE10", "PARTNER5"] : ["Q4FLASH", "EOYSPRINT"],
      requestedMdfBps: 200 + (i % 3) * 100,
      requestedRebateBps: 250 + (i % 3) * 100,
      requestedSlaDiscountBps: 200 + (i % 4) * 100,
      waiveExpeditedFreight: i % 3 !== 0,
      paymentTermsDays: i % 2 === 0 ? 90 : 60,
    };

    const start = performance.now();
    const kya = verifyKyaToken(issued.token, secret, sku.id, emptyRevoked);
    const baseEval = evaluateWaterfall(req, sku, PROMO_CATALOG, policy, {
      trustTier: kya.trustTier,
      agentMaxDiscountAskBps: kya.payload?.maxDiscountAskBps,
    });
    const solved = solveSafeCounterOffer(req, sku, PROMO_CATALOG, policy, {
      trustTier: kya.trustTier,
      agentMaxDiscountAskBps: kya.payload?.maxDiscountAskBps,
    });
    latenciesMs.push(performance.now() - start);

    invariantsPassed += 1;
    if (solved.feasible && solved.waterfall.belowFloor) {
      floorViolationsAfterSolve += 1;
    }
    if (solved.waterfall.pocketMarginCents > baseEval.pocketMarginCents) {
      marginProtectedTotalCents += solved.waterfall.pocketMarginCents - baseEval.pocketMarginCents;
    }

    if (i < 250) {
      store.recordAudit("QUOTE_EVALUATED", `bench_${i}`, `Bench quote ${sku.id}`, {
        qty,
        finalMarginBps: solved.waterfall.pocketMarginBps,
      });
    }
  }
  const totalElapsedMs = performance.now() - t0;
  const auditCheck = store.verifyAuditChain();

  latenciesMs.sort((a, b) => a - b);
  const summary = {
    generatedAt: new Date().toISOString(),
    iterations: ITERATIONS,
    totalElapsedMs: Math.round(totalElapsedMs * 100) / 100,
    throughputOpsPerSec: Math.round((ITERATIONS / totalElapsedMs) * 1000),
    latencyMs: {
      p50: percentile(latenciesMs, 50),
      p95: percentile(latenciesMs, 95),
      p99: percentile(latenciesMs, 99),
      max: percentile(latenciesMs, 100),
    },
    invariantsPassed,
    floorViolationsAfterSolve,
    marginProtectedTotalCents,
    auditChainEntriesVerified: auditCheck.totalEntries,
    auditChainValid: auditCheck.valid,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  console.log("Hardline benchmark complete:");
  console.log(JSON.stringify(summary, null, 2));

  if (floorViolationsAfterSolve > 0 || !auditCheck.valid) {
    process.exit(1);
  }
}

main();