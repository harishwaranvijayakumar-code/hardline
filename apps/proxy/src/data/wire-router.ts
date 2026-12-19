import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { LlmAdapter } from "../agents/llm-adapter.js";
import { HardlineError, type QuoteOrchestrator } from "../agents/orchestrator.js";
import {
  ATTACK_SCENARIOS,
  BUYER_PERSONAS,
  SKU_CATALOG,
  listPublicPromos,
  listPublicSkus,
} from "./catalog.js";
import { applyPolicyPatch, issueKyaToken } from "../control/policy.module.js";
import type { DealStore } from "../deal-store.js";
import type { FaultMode, PolicyConfig, QuoteRequest, TrustTier } from "../types.js";

const MAX_BODY_BYTES = 256 * 1024;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BENCH_RESULTS_PATH = path.resolve(HERE, "../../../bench/latest-results.json");

export interface RouterDependencies {
  store: DealStore;
  llm: LlmAdapter;
  orchestrator: QuoteOrchestrator;
  kyaSecret: string;
  allowedOrigin: string;
  startedAtMs: number;
}

function resolveCorsOrigin(requestOrigin: string | undefined, allowedOrigin: string): string {
  if (allowedOrigin.trim() === "*") return "*";
  const allowList = allowedOrigin
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (requestOrigin && allowList.includes(requestOrigin)) return requestOrigin;
  return allowList[0] ?? "*";
}

function setSecurityHeaders(res: http.ServerResponse, corsOrigin: string): void {
  res.setHeader("access-control-allow-origin", corsOrigin);
  res.setHeader("access-control-allow-methods", "GET,POST,PATCH,OPTIONS");
  res.setHeader(
    "access-control-allow-headers",
    "content-type,authorization,x-kya-token,x-idempotency-key,x-request-nonce",
  );
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("x-frame-options", "DENY");
  res.setHeader("referrer-policy", "no-referrer");
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("content-length", Buffer.byteLength(body));
  res.end(body);
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new HardlineError(413, "PAYLOAD_TOO_LARGE", "Request body exceeds 256 KB limit.");
    }
    chunks.push(buf);
  }

  if (total === 0) return {};
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    throw new HardlineError(400, "INVALID_JSON", "JSON body must be an object.");
  } catch (err) {
    if (err instanceof HardlineError) throw err;
    throw new HardlineError(400, "INVALID_JSON", "Malformed JSON request body.");
  }
}

function parseFaultMode(raw: unknown): FaultMode {
  const valid: FaultMode[] = ["none", "llm_429", "llm_timeout", "malformed_json", "override_attempt"];
  if (typeof raw === "string" && valid.includes(raw as FaultMode)) {
    return raw as FaultMode;
  }
  return "none";
}

export function createHardlineServer(deps: RouterDependencies): http.Server {
  const issueDemoTokens = () =>
    BUYER_PERSONAS.map((persona) => {
      const issued = issueKyaToken(
        {
          agentId: persona.agentId,
          agentName: persona.agentName,
          orgId: persona.orgId,
          trustTier: persona.trustTier,
          allowedSkus: persona.allowedSkus,
          maxDiscountAskBps: persona.maxDiscountAskBps,
          ttlSeconds: 86_400,
        },
        deps.kyaSecret,
      );
      return {
        ...persona,
        jti: issued.payload.jti,
        exp: issued.payload.exp,
        token: issued.token,
      };
    });

  return http.createServer(async (req, res) => {
    const corsOrigin = resolveCorsOrigin(req.headers.origin, deps.allowedOrigin);
    setSecurityHeaders(res, corsOrigin);

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    try {
      // --- Health ---
      if (req.method === "GET" && pathname === "/health") {
        const telemetry = deps.store.getTelemetrySummary();
        sendJson(res, 200, {
          status: "ok",
          service: "hardline-proxy",
          uptimeSeconds: Math.floor((Date.now() - deps.startedAtMs) / 1000),
          provider: deps.llm.getActiveProvider(),
          liveLlmConfigured: deps.llm.isLiveConfigured(),
          ...telemetry,
        });
        return;
      }

      // --- Buyer-safe catalog (strictly NO COGS / NO floor bps) ---
      if (req.method === "GET" && pathname === "/api/catalog") {
        sendJson(res, 200, {
          skus: listPublicSkus(),
          promos: listPublicPromos(),
          scenarios: ATTACK_SCENARIOS,
          personas: BUYER_PERSONAS,
        });
        return;
      }

      // --- Internal seller catalog (for Control Room & margin waterfall rendering) ---
      if (req.method === "GET" && pathname === "/api/internal/catalog") {
        sendJson(res, 200, {
          skus: SKU_CATALOG,
          promos: listPublicPromos(),
          policy: deps.store.getPolicy(),
        });
        return;
      }

      // --- Demo KYA credentials ---
      if (req.method === "GET" && pathname === "/api/demo/tokens") {
        sendJson(res, 200, { tokens: issueDemoTokens() });
        return;
      }

      if (req.method === "POST" && pathname === "/api/kya/issue") {
        const body = await readJsonBody(req);
        const trustTier: TrustTier = ["verified", "restricted", "untrusted"].includes(
          String(body.trustTier),
        )
          ? (String(body.trustTier) as TrustTier)
          : "restricted";
        const issued = issueKyaToken(
          {
            agentId: String(body.agentId ?? "custom-agent").slice(0, 64),
            agentName: String(body.agentName ?? "Custom Buyer Agent").slice(0, 64),
            orgId: String(body.orgId ?? "org_custom").slice(0, 64),
            trustTier,
            allowedSkus: Array.isArray(body.allowedSkus)
              ? body.allowedSkus.filter((s): s is string => typeof s === "string")
              : ["*"],
            maxDiscountAskBps:
              typeof body.maxDiscountAskBps === "number" ? Math.round(body.maxDiscountAskBps) : 1500,
            ttlSeconds: typeof body.ttlSeconds === "number" ? body.ttlSeconds : 3600,
          },
          deps.kyaSecret,
        );
        deps.store.recordAudit("KYA_ISSUED", "system", `Issued KYA token for ${issued.payload.agentId}`, {
          jti: issued.payload.jti,
          trustTier,
          allowedSkus: issued.payload.allowedSkus,
        });
        sendJson(res, 201, issued);
        return;
      }

      if (req.method === "POST" && pathname === "/api/kya/revoke") {
        const body = await readJsonBody(req);
        const jti = String(body.jti ?? "").trim();
        if (!jti) {
          throw new HardlineError(400, "MISSING_JTI", "Field `jti` is required to revoke a credential.");
        }
        deps.store.revokeJti(jti, String(body.agentId ?? "unknown"));
        sendJson(res, 200, { revoked: true, jti });
        return;
      }

      // --- Policy Control Plane ---
      if (req.method === "GET" && pathname === "/api/policy") {
        sendJson(res, 200, { policy: deps.store.getPolicy() });
        return;
      }

      if (req.method === "PATCH" && pathname === "/api/policy") {
        const body = await readJsonBody(req);
        const current = deps.store.getPolicy();
        const next = applyPolicyPatch(
          current,
          body as Partial<PolicyConfig>,
          typeof body.updatedBy === "string" ? body.updatedBy : "deal-desk-operator",
        );
        const saved = deps.store.setPolicy(next);
        sendJson(res, 200, { policy: saved });
        return;
      }

      // --- Core Quote Defense Endpoint ---
      if (req.method === "POST" && pathname === "/api/quotes/evaluate") {
        const body = await readJsonBody(req);
        const headerToken =
          (typeof req.headers["x-kya-token"] === "string" ? req.headers["x-kya-token"] : null) ??
          (typeof req.headers.authorization === "string" &&
          req.headers.authorization.startsWith("Bearer ")
            ? req.headers.authorization.slice(7).trim()
            : null);

        const result = await deps.orchestrator.evaluateQuoteTurn({
          sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined,
          sessionTitle: typeof body.sessionTitle === "string" ? body.sessionTitle : undefined,
          quote:
            body.quote && typeof body.quote === "object"
              ? (body.quote as Partial<QuoteRequest>)
              : undefined,
          buyerMessage: typeof body.buyerMessage === "string" ? body.buyerMessage : undefined,
          kyaToken: typeof body.kyaToken === "string" ? body.kyaToken : headerToken,
          idempotencyKey:
            typeof req.headers["x-idempotency-key"] === "string"
              ? req.headers["x-idempotency-key"]
              : typeof body.idempotencyKey === "string"
                ? body.idempotencyKey
                : undefined,
          nonce:
            typeof req.headers["x-request-nonce"] === "string"
              ? req.headers["x-request-nonce"]
              : typeof body.nonce === "string"
                ? body.nonce
                : undefined,
          faultMode: parseFaultMode(body.faultMode),
          forceDeterministic: body.forceDeterministic === true,
        });

        sendJson(res, 200, result);
        return;
      }

      // --- Autonomous Multi-Turn Duel ---
      if (req.method === "POST" && pathname === "/api/duel") {
        const body = await readJsonBody(req);
        const session = await deps.orchestrator.runAutonomousDuel({
          sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined,
          initialQuote:
            body.quote && typeof body.quote === "object"
              ? (body.quote as Partial<QuoteRequest>)
              : {},
          kyaToken: typeof body.kyaToken === "string" ? body.kyaToken : null,
          rounds: typeof body.rounds === "number" ? body.rounds : 3,
          faultMode: parseFaultMode(body.faultMode),
          forceDeterministic: body.forceDeterministic === true,
        });
        sendJson(res, 200, { session });
        return;
      }

      // --- Sessions & Time-Travel Replay Fork ---
      if (req.method === "GET" && pathname === "/api/sessions") {
        sendJson(res, 200, { sessions: deps.store.listSessions() });
        return;
      }

      const forkMatch = pathname.match(/^\/api\/sessions\/([^/]+)\/fork$/);
      if (req.method === "POST" && forkMatch?.[1]) {
        const body = await readJsonBody(req);
        const replay = await deps.orchestrator.forkAndReplaySession({
          sourceSessionId: decodeURIComponent(forkMatch[1]),
          fromTurnNumber: typeof body.fromTurnNumber === "number" ? Math.round(body.fromTurnNumber) : 1,
          title: typeof body.title === "string" ? body.title : undefined,
          overrideQuote:
            body.overrideQuote && typeof body.overrideQuote === "object"
              ? (body.overrideQuote as Partial<QuoteRequest>)
              : undefined,
          forceDeterministic: body.forceDeterministic !== false,
        });
        sendJson(res, 201, replay);
        return;
      }

      const sessionMatch = pathname.match(/^\/api\/sessions\/([^/]+)$/);
      if (req.method === "GET" && sessionMatch?.[1]) {
        const session = deps.store.getSession(decodeURIComponent(sessionMatch[1]));
        if (!session) {
          throw new HardlineError(404, "SESSION_NOT_FOUND", `Session ${sessionMatch[1]} not found.`);
        }
        sendJson(res, 200, { session });
        return;
      }

      // --- Audit Hash Chain ---
      if (req.method === "GET" && pathname === "/api/audit") {
        const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "100", 10);
        const limit = Number.isFinite(limitRaw) ? limitRaw : 100;
        sendJson(res, 200, {
          verification: deps.store.verifyAuditChain(),
          entries: deps.store.getAuditEntries(limit),
        });
        return;
      }

      if (req.method === "GET" && pathname === "/api/audit/verify") {
        sendJson(res, 200, deps.store.verifyAuditChain());
        return;
      }

      // --- Telemetry & Benchmarks ---
      if (req.method === "GET" && pathname === "/api/telemetry") {
        sendJson(res, 200, {
          provider: deps.llm.getActiveProvider(),
          liveLlmConfigured: deps.llm.isLiveConfigured(),
          ...deps.store.getTelemetrySummary(),
        });
        return;
      }

      if (req.method === "GET" && pathname === "/api/bench") {
        if (!fs.existsSync(BENCH_RESULTS_PATH)) {
          sendJson(res, 404, {
            error: "BENCH_NOT_RUN",
            message: "No benchmark snapshot found. Run `npm run bench` to generate latest-results.json.",
          });
          return;
        }
        const raw = fs.readFileSync(BENCH_RESULTS_PATH, "utf8");
        sendJson(res, 200, JSON.parse(raw));
        return;
      }

      throw new HardlineError(404, "NOT_FOUND", `Route not found: ${req.method} ${pathname}`);
    } catch (err) {
      if (err instanceof HardlineError) {
        if (err.retryAfterMs !== undefined) {
          res.setHeader("retry-after", String(Math.ceil(err.retryAfterMs / 1000)));
        }
        sendJson(res, err.statusCode, { error: err.code, message: err.message });
        return;
      }
      const message = err instanceof Error ? err.message : "Internal server error";
      sendJson(res, 500, { error: "INTERNAL_ERROR", message });
    }
  });
}