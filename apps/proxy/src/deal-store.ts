import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  AuditEntry,
  AuditVerificationResult,
  CircuitBreakerSnapshot,
  NegotiationSession,
  NegotiationTurn,
  PolicyConfig,
} from "./types.js";
import { createDefaultPolicy } from "./control/policy.module.js";

const GENESIS_HASH = "0".repeat(64);

interface RateWindow {
  timestamps: number[];
}

interface IdempotencyRecord<T> {
  value: T;
  expiresAt: number;
}

export function computeAuditHash(entry: Omit<AuditEntry, "entryHash">): string {
  const canonical = JSON.stringify({
    seq: entry.seq,
    timestamp: entry.timestamp,
    eventType: entry.eventType,
    sessionId: entry.sessionId,
    policyVersion: entry.policyVersion,
    summary: entry.summary,
    data: entry.data,
    prevHash: entry.prevHash,
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export function verifyAuditEntries(entries: ReadonlyArray<AuditEntry>): AuditVerificationResult {
  let prevHash = GENESIS_HASH;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    if (entry.seq !== i + 1) {
      return { valid: false, totalEntries: entries.length, brokenAtSeq: entry.seq, headHash: prevHash };
    }
    if (entry.prevHash !== prevHash) {
      return { valid: false, totalEntries: entries.length, brokenAtSeq: entry.seq, headHash: prevHash };
    }
    const { entryHash, ...rest } = entry;
    const recomputed = computeAuditHash(rest);
    if (recomputed !== entryHash) {
      return { valid: false, totalEntries: entries.length, brokenAtSeq: entry.seq, headHash: prevHash };
    }
    prevHash = entryHash;
  }
  return { valid: true, totalEntries: entries.length, brokenAtSeq: null, headHash: prevHash };
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export class DealStore {
  private policy: PolicyConfig;
  private readonly auditLog: AuditEntry[] = [];
  private readonly sessions = new Map<string, NegotiationSession>();
  private readonly revokedJtis = new Set<string>();
  private readonly rateWindows = new Map<string, RateWindow>();
  private readonly idempotencyCache = new Map<string, IdempotencyRecord<NegotiationTurn>>();
  private readonly usedNonces = new Map<string, number>();
  private readonly auditLogPath: string | null;

  // Circuit breaker state
  private cbState: CircuitBreakerSnapshot["state"] = "closed";
  private cbConsecutiveFailures = 0;
  private cbOpenedAtMs: number | null = null;
  private cbTotalCalls = 0;
  private cbTotalFailures = 0;
  private cbTotalFallbacks = 0;
  private cbTrippedCount = 0;

  // Live telemetry counters
  private dealsEvaluated = 0;
  private dealsBlocked = 0;
  private dealsApproved = 0;
  private securityFlagsCount = 0;
  private totalMarginProtectedCents = 0;

  constructor(options?: { initialPolicy?: PolicyConfig; auditLogPath?: string | null }) {
    this.policy = options?.initialPolicy ?? createDefaultPolicy();
    this.auditLogPath = options?.auditLogPath?.trim() ? path.resolve(options.auditLogPath.trim()) : null;
  }

  getPolicy(): PolicyConfig {
    return structuredClone(this.policy);
  }

  setPolicy(next: PolicyConfig): PolicyConfig {
    this.policy = structuredClone(next);
    this.recordAudit("POLICY_UPDATED", "system", `Policy updated to v${next.version} by ${next.updatedBy}`, {
      floorMarginBps: next.floorMarginBps,
      autoApproveMarginBps: next.autoApproveMarginBps,
      maxStackedPromos: next.maxStackedPromos,
      maxMdfBps: next.maxMdfBps,
      maxRebateBps: next.maxRebateBps,
      maxPaymentTermsDays: next.maxPaymentTermsDays,
      allowFreightWaiver: next.allowFreightWaiver,
    });
    return this.getPolicy();
  }

  revokeJti(jti: string, agentId: string): void {
    this.revokedJtis.add(jti);
    this.recordAudit("KYA_REVOKED", "system", `Revoked KYA credential ${jti} (${agentId})`, {
      jti,
      agentId,
    });
  }

  getRevokedJtis(): ReadonlySet<string> {
    return this.revokedJtis;
  }

  checkRateLimit(key: string, nowMs = Date.now()): RateLimitResult {
    const windowMs = this.policy.rateLimitWindowMs;
    const maxReq = this.policy.rateLimitMaxRequests;
    const cutoff = nowMs - windowMs;

    let entry = this.rateWindows.get(key);
    if (!entry) {
      entry = { timestamps: [] };
      this.rateWindows.set(key, entry);
    }

    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);
    if (entry.timestamps.length >= maxReq) {
      const oldest = entry.timestamps[0] ?? nowMs;
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(0, oldest + windowMs - nowMs),
      };
    }

    entry.timestamps.push(nowMs);
    return {
      allowed: true,
      remaining: Math.max(0, maxReq - entry.timestamps.length),
      retryAfterMs: 0,
    };
  }

  consumeRequestNonce(agentId: string, nonce: string | undefined, nowMs = Date.now()): boolean {
    if (!nonce || !nonce.trim()) return true;
    const key = `${agentId}:${nonce.trim()}`;
    // Sweep expired nonces opportunistically
    if (this.usedNonces.size > 5000) {
      for (const [k, exp] of this.usedNonces) {
        if (exp <= nowMs) this.usedNonces.delete(k);
      }
    }
    const existing = this.usedNonces.get(key);
    if (existing !== undefined && existing > nowMs) {
      return false;
    }
    this.usedNonces.set(key, nowMs + 10 * 60_000);
    return true;
  }

  getIdempotentTurn(key: string, nowMs = Date.now()): NegotiationTurn | null {
    const hit = this.idempotencyCache.get(key);
    if (!hit) return null;
    if (hit.expiresAt <= nowMs) {
      this.idempotencyCache.delete(key);
      return null;
    }
    return structuredClone(hit.value);
  }

  saveIdempotentTurn(key: string, turn: NegotiationTurn, ttlMs = 15 * 60_000, nowMs = Date.now()): void {
    this.idempotencyCache.set(key, {
      value: structuredClone(turn),
      expiresAt: nowMs + ttlMs,
    });
  }

  // --- Circuit breaker ---
  canCallLlm(nowMs = Date.now()): boolean {
    if (this.cbState === "closed") return true;
    if (this.cbState === "open") {
      if (this.cbOpenedAtMs !== null && nowMs - this.cbOpenedAtMs >= this.policy.circuitBreakerCooldownMs) {
        this.cbState = "half-open";
        this.recordAudit("CIRCUIT_STATE_CHANGED", "system", "Circuit breaker moved to half-open probe", {
          state: "half-open",
        });
        return true;
      }
      return false;
    }
    return true;
  }

  recordLlmSuccess(): void {
    this.cbTotalCalls += 1;
    if (this.cbState !== "closed") {
      this.cbState = "closed";
      this.cbOpenedAtMs = null;
      this.recordAudit("CIRCUIT_STATE_CHANGED", "system", "Circuit breaker recovered to closed", {
        state: "closed",
      });
    }
    this.cbConsecutiveFailures = 0;
  }

  recordLlmFailure(reason: string, sessionId: string, nowMs = Date.now()): void {
    this.cbTotalCalls += 1;
    this.cbTotalFailures += 1;
    this.cbConsecutiveFailures += 1;
    if (this.cbConsecutiveFailures >= this.policy.circuitBreakerFailureThreshold && this.cbState !== "open") {
      this.cbState = "open";
      this.cbOpenedAtMs = nowMs;
      this.cbTrippedCount += 1;
      this.recordAudit(
        "CIRCUIT_STATE_CHANGED",
        sessionId,
        `Circuit breaker tripped OPEN after ${this.cbConsecutiveFailures} failures (${reason})`,
        { state: "open", reason, consecutiveFailures: this.cbConsecutiveFailures },
      );
    }
  }

  recordLlmFallback(): void {
    this.cbTotalFallbacks += 1;
  }

  getCircuitBreakerSnapshot(): CircuitBreakerSnapshot {
    return {
      state: this.cbState,
      consecutiveFailures: this.cbConsecutiveFailures,
      failureThreshold: this.policy.circuitBreakerFailureThreshold,
      cooldownMs: this.policy.circuitBreakerCooldownMs,
      openedAtMs: this.cbOpenedAtMs,
      totalCalls: this.cbTotalCalls,
      totalFailures: this.cbTotalFailures,
      totalFallbacks: this.cbTotalFallbacks,
      trippedCount: this.cbTrippedCount,
    };
  }

  // --- Audit hash chain ---
  recordAudit(
    eventType: AuditEntry["eventType"],
    sessionId: string,
    summary: string,
    data: Record<string, unknown>,
  ): AuditEntry {
    const prevHash = this.auditLog.length > 0 ? this.auditLog[this.auditLog.length - 1]!.entryHash : GENESIS_HASH;
    const base: Omit<AuditEntry, "entryHash"> = {
      seq: this.auditLog.length + 1,
      timestamp: new Date().toISOString(),
      eventType,
      sessionId,
      policyVersion: this.policy.version,
      summary,
      data: structuredClone(data),
      prevHash,
    };
    const entry: AuditEntry = { ...base, entryHash: computeAuditHash(base) };
    this.auditLog.push(entry);

    if (this.auditLogPath) {
      try {
        fs.mkdirSync(path.dirname(this.auditLogPath), { recursive: true });
        fs.appendFileSync(this.auditLogPath, `${JSON.stringify(entry)}\n`, "utf8");
      } catch {
        // Keep proxy operational even on read-only hosting filesystems
      }
    }

    return structuredClone(entry);
  }

  getAuditEntries(limit = 100): AuditEntry[] {
    const safeLimit = Math.max(1, Math.min(1000, Math.round(limit)));
    return structuredClone(this.auditLog.slice(-safeLimit));
  }

  getHeadHash(): string {
    return this.auditLog.length > 0 ? this.auditLog[this.auditLog.length - 1]!.entryHash : GENESIS_HASH;
  }

  verifyAuditChain(): AuditVerificationResult {
    return verifyAuditEntries(this.auditLog);
  }

  // --- Sessions & time-travel forks ---
  ensureSession(sessionId: string | undefined, skuId: string, title?: string): NegotiationSession {
    const id = sessionId?.trim() || `sess_${crypto.randomBytes(6).toString("hex")}`;
    let session = this.sessions.get(id);
    if (!session) {
      const now = new Date().toISOString();
      session = {
        sessionId: id,
        title: title?.trim() || `Quote Negotiation (${skuId})`,
        createdAt: now,
        updatedAt: now,
        forkedFromSessionId: null,
        forkedFromTurn: null,
        skuId,
        tokensUsed: 0,
        costMicroUsd: 0,
        turns: [],
      };
      this.sessions.set(id, session);
    }
    return structuredClone(session);
  }

  appendTurn(sessionId: string, skuId: string, turn: NegotiationTurn, title?: string): NegotiationSession {
    let session = this.sessions.get(sessionId);
    if (!session) {
      const now = new Date().toISOString();
      session = {
        sessionId,
        title: title?.trim() || `Quote Negotiation (${skuId})`,
        createdAt: now,
        updatedAt: now,
        forkedFromSessionId: null,
        forkedFromTurn: null,
        skuId,
        tokensUsed: 0,
        costMicroUsd: 0,
        turns: [],
      };
      this.sessions.set(sessionId, session);
    }

    session.turns.push(structuredClone(turn));
    session.tokensUsed += turn.totalTokensUsed;
    session.costMicroUsd += turn.totalCostMicroUsd;
    session.updatedAt = new Date().toISOString();

    this.dealsEvaluated += 1;
    if (turn.decision === "AUTO_APPROVE") this.dealsApproved += 1;
    if (turn.decision === "BLOCK_AND_COUNTER" || turn.decision === "ESCALATE_HUMAN" || turn.decision === "REJECTED_SECURITY") {
      this.dealsBlocked += 1;
    }
    if (turn.security.findings.length > 0) this.securityFlagsCount += 1;
    if (turn.counterOffer && turn.counterOffer.waterfall.pocketMarginCents > turn.requestedWaterfall.pocketMarginCents) {
      this.totalMarginProtectedCents +=
        turn.counterOffer.waterfall.pocketMarginCents - turn.requestedWaterfall.pocketMarginCents;
    }

    return structuredClone(session);
  }

  createForkSession(sourceSessionId: string, fromTurnNumber: number, title?: string): NegotiationSession | null {
    const source = this.sessions.get(sourceSessionId);
    if (!source) return null;
    const prefixTurns = source.turns.filter((t) => t.turnNumber < fromTurnNumber);
    const now = new Date().toISOString();
    const forkId = `fork_${crypto.randomBytes(6).toString("hex")}`;
    const fork: NegotiationSession = {
      sessionId: forkId,
      title: title?.trim() || `Replay Fork of ${source.sessionId} @ Turn ${fromTurnNumber}`,
      createdAt: now,
      updatedAt: now,
      forkedFromSessionId: source.sessionId,
      forkedFromTurn: fromTurnNumber,
      skuId: source.skuId,
      tokensUsed: 0,
      costMicroUsd: 0,
      turns: structuredClone(prefixTurns),
    };
    this.sessions.set(forkId, fork);
    this.recordAudit(
      "SESSION_FORKED",
      forkId,
      `Forked ${source.sessionId} at turn ${fromTurnNumber} under policy v${this.policy.version}`,
      { sourceSessionId: source.sessionId, fromTurnNumber, policyVersion: this.policy.version },
    );
    return structuredClone(fork);
  }

  getSession(sessionId: string): NegotiationSession | null {
    const found = this.sessions.get(sessionId);
    return found ? structuredClone(found) : null;
  }

  listSessions(): Array<{
    sessionId: string;
    title: string;
    skuId: string;
    turnCount: number;
    latestDecision: string | null;
    forkedFromSessionId: string | null;
    tokensUsed: number;
    costMicroUsd: number;
    updatedAt: string;
  }> {
    return Array.from(this.sessions.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((s) => ({
        sessionId: s.sessionId,
        title: s.title,
        skuId: s.skuId,
        turnCount: s.turns.length,
        latestDecision: s.turns.length > 0 ? s.turns[s.turns.length - 1]!.decision : null,
        forkedFromSessionId: s.forkedFromSessionId,
        tokensUsed: s.tokensUsed,
        costMicroUsd: s.costMicroUsd,
        updatedAt: s.updatedAt,
      }));
  }

  getTelemetrySummary() {
    const chain = this.verifyAuditChain();
    return {
      policyVersion: this.policy.version,
      floorMarginBps: this.policy.floorMarginBps,
      autoApproveMarginBps: this.policy.autoApproveMarginBps,
      dealsEvaluated: this.dealsEvaluated,
      dealsApproved: this.dealsApproved,
      dealsBlocked: this.dealsBlocked,
      securityFlagsCount: this.securityFlagsCount,
      totalMarginProtectedCents: this.totalMarginProtectedCents,
      activeSessions: this.sessions.size,
      auditEntries: chain.totalEntries,
      auditValid: chain.valid,
      auditHeadHash: chain.headHash,
      circuitBreaker: this.getCircuitBreakerSnapshot(),
    };
  }
}