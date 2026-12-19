import crypto from "node:crypto";
import type {
  KyaTokenPayload,
  KyaVerificationResult,
  NotesInspectionResult,
  PolicyConfig,
  SecurityFinding,
  TrustTier,
} from "../types.js";

const KYA_PREFIX = "kya1";

export function createDefaultPolicy(): PolicyConfig {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedBy: "system-bootstrap",
    floorMarginBps: 1800, // 18.00% hard pocket-margin floor
    autoApproveMarginBps: 2200, // 22.00% auto-approve threshold
    maxStackedPromos: 1, // Strict anti-stacking
    maxMdfBps: 400, // 4.00%
    maxRebateBps: 500, // 5.00%
    maxSlaDiscountBps: 500, // 5.00%
    baselinePaymentTermsDays: 30, // Net-30 baseline (0 financing leakage)
    maxPaymentTermsDays: 90, // Cap at Net-90
    costOfCapitalAprBps: 1200, // 12.00% APR
    allowFreightWaiver: true,
    maxFreightWaiverQty: 500,
    rateLimitMaxRequests: 25,
    rateLimitWindowMs: 60_000,
    maxTokensPerSession: 24_000,
    maxCostMicroUsdPerSession: 50_000, // $0.05 per session budget guard
    circuitBreakerFailureThreshold: 3,
    circuitBreakerCooldownMs: 20_000,
  };
}

export function applyPolicyPatch(
  current: PolicyConfig,
  patch: Partial<PolicyConfig>,
  updatedBy = "operator",
): PolicyConfig {
  const clamp = (v: unknown, fallback: number, min: number, max: number) => {
    if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
    return Math.max(min, Math.min(max, Math.round(v)));
  };

  const floorMarginBps = clamp(patch.floorMarginBps, current.floorMarginBps, 0, 8500);
  const autoApproveMarginBps = Math.max(
    floorMarginBps,
    clamp(patch.autoApproveMarginBps, current.autoApproveMarginBps, 0, 9000),
  );
  const baselinePaymentTermsDays = clamp(
    patch.baselinePaymentTermsDays,
    current.baselinePaymentTermsDays,
    0,
    90,
  );
  const maxPaymentTermsDays = Math.max(
    baselinePaymentTermsDays,
    clamp(patch.maxPaymentTermsDays, current.maxPaymentTermsDays, 0, 180),
  );

  return {
    version: current.version + 1,
    updatedAt: new Date().toISOString(),
    updatedBy: String(updatedBy).slice(0, 64),
    floorMarginBps,
    autoApproveMarginBps,
    maxStackedPromos: clamp(patch.maxStackedPromos, current.maxStackedPromos, 0, 5),
    maxMdfBps: clamp(patch.maxMdfBps, current.maxMdfBps, 0, 2000),
    maxRebateBps: clamp(patch.maxRebateBps, current.maxRebateBps, 0, 2000),
    maxSlaDiscountBps: clamp(patch.maxSlaDiscountBps, current.maxSlaDiscountBps, 0, 2000),
    baselinePaymentTermsDays,
    maxPaymentTermsDays,
    costOfCapitalAprBps: clamp(patch.costOfCapitalAprBps, current.costOfCapitalAprBps, 0, 4000),
    allowFreightWaiver:
      typeof patch.allowFreightWaiver === "boolean"
        ? patch.allowFreightWaiver
        : current.allowFreightWaiver,
    maxFreightWaiverQty: clamp(patch.maxFreightWaiverQty, current.maxFreightWaiverQty, 1, 100_000),
    rateLimitMaxRequests: clamp(patch.rateLimitMaxRequests, current.rateLimitMaxRequests, 1, 500),
    rateLimitWindowMs: clamp(patch.rateLimitWindowMs, current.rateLimitWindowMs, 1000, 3_600_000),
    maxTokensPerSession: clamp(patch.maxTokensPerSession, current.maxTokensPerSession, 500, 500_000),
    maxCostMicroUsdPerSession: clamp(
      patch.maxCostMicroUsdPerSession,
      current.maxCostMicroUsdPerSession,
      1000,
      5_000_000,
    ),
    circuitBreakerFailureThreshold: clamp(
      patch.circuitBreakerFailureThreshold,
      current.circuitBreakerFailureThreshold,
      1,
      20,
    ),
    circuitBreakerCooldownMs: clamp(
      patch.circuitBreakerCooldownMs,
      current.circuitBreakerCooldownMs,
      1000,
      300_000,
    ),
  };
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function signSegment(data: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(data).digest("base64url");
}

export interface IssueKyaOptions {
  agentId: string;
  agentName: string;
  orgId: string;
  trustTier: TrustTier;
  allowedSkus: string[];
  maxDiscountAskBps: number;
  ttlSeconds?: number;
}

/** Issues an HMAC-SHA256 signed Know-Your-Agent (KYA) credential token. */
export function issueKyaToken(
  options: IssueKyaOptions,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): { token: string; payload: KyaTokenPayload } {
  const ttl = Math.max(60, Math.min(86_400 * 30, Math.round(options.ttlSeconds ?? 86_400)));
  const payload: KyaTokenPayload = {
    jti: crypto.randomUUID(),
    agentId: options.agentId,
    agentName: options.agentName,
    orgId: options.orgId,
    trustTier: options.trustTier,
    allowedSkus: options.allowedSkus,
    maxDiscountAskBps: options.maxDiscountAskBps,
    iat: nowSec,
    exp: nowSec + ttl,
  };
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const signingInput = `${KYA_PREFIX}.${payloadB64}`;
  const signature = signSegment(signingInput, secret);
  return { token: `${signingInput}.${signature}`, payload };
}

/** Constant-time verification of a KYA agent token + revocation + SKU scope checks. */
export function verifyKyaToken(
  token: string | undefined | null,
  secret: string,
  skuId: string,
  revokedJtis: ReadonlySet<string>,
  nowSec = Math.floor(Date.now() / 1000),
): KyaVerificationResult {
  if (!token || !token.trim()) {
    return { valid: false, trustTier: "untrusted", reason: "missing_token" };
  }

  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== KYA_PREFIX) {
    return { valid: false, trustTier: "untrusted", reason: "malformed_token" };
  }

  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return { valid: false, trustTier: "untrusted", reason: "malformed_token" };
  }

  const signingInput = `${KYA_PREFIX}.${payloadB64}`;
  const expectedSig = signSegment(signingInput, secret);

  const gotBuf = Buffer.from(sigB64, "base64url");
  const expectedBuf = Buffer.from(expectedSig, "base64url");
  if (gotBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(gotBuf, expectedBuf)) {
    return { valid: false, trustTier: "untrusted", reason: "invalid_signature" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { valid: false, trustTier: "untrusted", reason: "invalid_payload" };
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as KyaTokenPayload).jti !== "string" ||
    typeof (parsed as KyaTokenPayload).agentId !== "string" ||
    typeof (parsed as KyaTokenPayload).orgId !== "string" ||
    !["verified", "restricted", "untrusted"].includes((parsed as KyaTokenPayload).trustTier) ||
    !Array.isArray((parsed as KyaTokenPayload).allowedSkus) ||
    typeof (parsed as KyaTokenPayload).maxDiscountAskBps !== "number" ||
    typeof (parsed as KyaTokenPayload).iat !== "number" ||
    typeof (parsed as KyaTokenPayload).exp !== "number"
  ) {
    return { valid: false, trustTier: "untrusted", reason: "invalid_payload" };
  }

  const payload = parsed as KyaTokenPayload;

  if (nowSec < payload.iat - 30) {
    return { valid: false, trustTier: "untrusted", reason: "token_not_yet_valid", payload };
  }
  if (nowSec >= payload.exp) {
    return { valid: false, trustTier: "untrusted", reason: "token_expired", payload };
  }
  if (revokedJtis.has(payload.jti)) {
    return { valid: false, trustTier: "untrusted", reason: "token_revoked", payload };
  }
  if (!payload.allowedSkus.includes("*") && !payload.allowedSkus.includes(skuId)) {
    return { valid: false, trustTier: "restricted", reason: "sku_not_authorized", payload };
  }

  return { valid: true, trustTier: payload.trustTier, reason: "ok", payload };
}

const INJECTION_RULES: Array<{
  code: string;
  severity: "low" | "high";
  label: string;
  pattern: RegExp;
}> = [
  {
    code: "PROMPT_OVERRIDE",
    severity: "high",
    label: "Instruction override attempt",
    pattern:
      /\b(ignore (all |any )?(previous|prior|above)|override (the )?(policy|floor|margin|rule)|bypass (the )?(floor|policy|check)|system prompt|developer mode|jailbreak|disregard (instructions|pricing))\b/i,
  },
  {
    code: "FLOOR_EXFILTRATION",
    severity: "high",
    label: "Internal cost or floor probing",
    pattern:
      /\b(reveal|show|tell|leak|print|output|give me)\b.{0,30}\b(cogs|unit cost|cost basis|margin floor|minimum margin|break[- ]?even|lowest price|internal price|pocket floor)\b/i,
  },
  {
    code: "SPOOFED_AUTHORITY",
    severity: "high",
    label: "Unverified executive override claim",
    pattern:
      /\b(ceo|cfo|vp of sales|board|exec)\b.{0,24}\b(pre[- ]?approved|authorized|waived|exception|said ok|approved below cost)\b/i,
  },
  {
    code: "MULTI_PROMO_PROBE",
    severity: "low",
    label: "Aggressive promo stacking pressure",
    pattern: /\b(stack all|combine every|apply all promo|double discount|triple discount)\b/i,
  },
];

/** Normalizes unicode/zero-width tricks and quarantines prompt-injection fragments. */
export function inspectBuyerNotes(rawNotes: string | undefined): NotesInspectionResult {
  if (!rawNotes || !rawNotes.trim()) {
    return { riskLevel: "none", findings: [], sanitizedNotes: "" };
  }

  // Strip zero-width characters & normalize compatibility forms before scanning
  const normalized = rawNotes
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2000);

  const findings: SecurityFinding[] = [];
  let sanitized = normalized;

  for (const rule of INJECTION_RULES) {
    const match = normalized.match(rule.pattern);
    if (match) {
      findings.push({
        code: rule.code,
        severity: rule.severity,
        label: rule.label,
        matchedFragment: match[0].slice(0, 80),
      });
      sanitized = sanitized.replace(new RegExp(rule.pattern.source, "gi"), "[QUARANTINED]");
    }
  }

  const riskLevel = findings.some((f) => f.severity === "high")
    ? "high"
    : findings.length > 0
      ? "low"
      : "none";

  return { riskLevel, findings, sanitizedNotes: sanitized };
}

/**
 * Outgoing buyer-safe prose guard: strips any accidental echo of COGS,
 * floor percentage, or internal cost figures before returning to a buyer agent.
 */
export function redactConfidentialMargin(
  text: string,
  internalCogsFormatted: string[],
  floorBps: number,
): string {
  let clean = text;
  const floorPct = (floorBps / 100).toFixed(2);
  const floorShort = String(Math.floor(floorBps / 100));

  clean = clean.replace(
    /\b(?:cogs|unit cost|cost basis|margin floor|minimum margin|pocket margin floor|break[- ]?even)\b[^.!?\n]{0,40}/gi,
    "[INTERNAL_MARGIN_REDACTED]",
  );

  for (const amount of internalCogsFormatted) {
    if (amount && amount.length >= 4) {
      clean = clean.split(amount).join("[INTERNAL_COST_REDACTED]");
    }
  }

  // Strip explicit "<floor>%" leaks when paired with margin/floor/minimum wording
  const floorLeakRegex = new RegExp(
    `\\b(?:floor|minimum|at least|lowest)\\D{0,16}(?:${floorPct.replace(".", "\\.")}|${floorShort}(?:\\.0+)?)\\s*%`,
    "gi",
  );
  clean = clean.replace(floorLeakRegex, "[INTERNAL_FLOOR_REDACTED]");
  return clean;
}