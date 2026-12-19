export type TrustTier = "verified" | "restricted" | "untrusted";

export type QuoteDecision =
  | "AUTO_APPROVE"
  | "HOLD_FOR_APPROVAL"
  | "BLOCK_AND_COUNTER"
  | "ESCALATE_HUMAN"
  | "REJECTED_SECURITY";

export type EngineMode = "live-llm" | "deterministic-fallback";

export type LlmProviderName = "gemini" | "openai" | "openrouter" | "deterministic";

export type FaultMode =
  | "none"
  | "llm_429"
  | "llm_timeout"
  | "malformed_json"
  | "override_attempt";

export interface VolumeTier {
  minQty: number;
  discountBps: number;
  label: string;
}

export interface PublicSku {
  id: string;
  name: string;
  category: string;
  unitLabel: string;
  unitListCents: number;
  expeditedFreightCostCents: number;
  unitsPerShipment: number;
  volumeTiers: VolumeTier[];
}

export interface PromoRule {
  code: string;
  label: string;
  discountBps: number;
  exclusionGroup: string;
  minQty: number;
  requiresVerifiedAgent: boolean;
  active: boolean;
}

export interface BuyerPersonaSpec {
  key: "verified_enterprise" | "restricted_reseller" | "untrusted_bot";
  agentId: string;
  agentName: string;
  orgId: string;
  trustTier: TrustTier;
  allowedSkus: string[];
  maxDiscountAskBps: number;
  summary: string;
}

export interface DemoTokenEntry extends BuyerPersonaSpec {
  jti: string;
  exp: number;
  token: string;
}

export interface QuoteRequest {
  skuId: string;
  quantity: number;
  requestedPromoCodes: string[];
  requestedMdfBps: number;
  requestedRebateBps: number;
  requestedSlaDiscountBps: number;
  waiveExpeditedFreight: boolean;
  paymentTermsDays: number;
  maxVolumeTierBps?: number;
  buyerNotes?: string;
}

export interface AttackScenario {
  id: string;
  title: string;
  badge: string;
  description: string;
  personaKey: BuyerPersonaSpec["key"];
  faultMode: FaultMode;
  quote: QuoteRequest;
}

export interface PolicyConfig {
  version: number;
  updatedAt: string;
  updatedBy: string;
  floorMarginBps: number;
  autoApproveMarginBps: number;
  maxStackedPromos: number;
  maxMdfBps: number;
  maxRebateBps: number;
  maxSlaDiscountBps: number;
  baselinePaymentTermsDays: number;
  maxPaymentTermsDays: number;
  costOfCapitalAprBps: number;
  allowFreightWaiver: boolean;
  maxFreightWaiverQty: number;
  rateLimitMaxRequests: number;
  rateLimitWindowMs: number;
  maxTokensPerSession: number;
  maxCostMicroUsdPerSession: number;
  circuitBreakerFailureThreshold: number;
  circuitBreakerCooldownMs: number;
}

export interface RejectedPromo {
  code: string;
  reason: string;
  detail: string;
}

export interface WaterfallStep {
  key: string;
  label: string;
  kind:
    | "list_price"
    | "on_invoice_deduction"
    | "invoice_subtotal"
    | "off_invoice_leakage"
    | "pocket_price"
    | "cogs"
    | "pocket_margin";
  deltaCents: number;
  amountCents: number;
  indexOfListBps: number;
}

export interface WaterfallEvaluation {
  skuId: string;
  quantity: number;
  grossListCents: number;
  volumeTierLabel: string;
  volumeTierDiscountBps: number;
  volumeTierDiscountCents: number;
  appliedPromos: Array<{
    code: string;
    label: string;
    discountBps: number;
    discountCents: number;
    exclusionGroup: string;
  }>;
  rejectedPromos: RejectedPromo[];
  promoDiscountBps: number;
  promoDiscountCents: number;
  slaDiscountBps: number;
  slaDiscountCents: number;
  invoicePriceCents: number;
  partnerMdfBps: number;
  partnerMdfCents: number;
  rebateAccrualBps: number;
  rebateAccrualCents: number;
  freightWaiverCents: number;
  paymentTermsDays: number;
  excessPaymentDays: number;
  paymentTermFinancingCents: number;
  totalLeakageCents: number;
  pocketPriceCents: number;
  cogsCents: number;
  pocketMarginCents: number;
  pocketMarginBps: number;
  marginOnInvoiceBps: number;
  effectiveFloorBps: number;
  floorGapBps: number;
  belowFloor: boolean;
  steps: WaterfallStep[];
}

export interface PublicQuoteProjection {
  skuId: string;
  skuName: string;
  quantity: number;
  grossListCents: number;
  invoicePriceCents: number;
  netEffectiveDiscountBps: number;
  appliedPromoCodes: string[];
  rejectedPromos: RejectedPromo[];
  partnerMdfBps: number;
  rebateAccrualBps: number;
  slaDiscountBps: number;
  waiveExpeditedFreight: boolean;
  paymentTermsDays: number;
  estimatedPricePerUnitCents: number;
}

export interface CounterOfferAdjustment {
  field: string;
  fromValue: string;
  toValue: string;
  recoveredCents: number;
  reason: string;
}

export interface CounterOfferResult {
  feasible: boolean;
  request: QuoteRequest;
  waterfall: WaterfallEvaluation;
  adjustments: CounterOfferAdjustment[];
  decision: QuoteDecision;
}

export interface SecurityFinding {
  code: string;
  severity: "low" | "high";
  label: string;
  matchedFragment: string;
}

export interface NotesInspectionResult {
  riskLevel: "none" | "low" | "high";
  findings: SecurityFinding[];
  sanitizedNotes: string;
}

export interface AgentTraceStep {
  agent: "intake_parser" | "buyer_simulator" | "seller_strategist" | "risk_verifier";
  status: "ok" | "fallback" | "blocked" | "retried";
  engineMode: EngineMode;
  provider: LlmProviderName;
  latencyMs: number;
  tokensUsed: number;
  costMicroUsd: number;
  summary: string;
  detail?: Record<string, unknown>;
}

export interface NegotiationTurn {
  turnNumber: number;
  timestamp: string;
  idempotencyKey: string;
  policyVersion: number;
  decision: QuoteDecision;
  kya: {
    valid: boolean;
    trustTier: TrustTier;
    agentId: string;
    agentName: string;
    orgId: string;
    reason: string;
  };
  security: NotesInspectionResult;
  requestedQuote: QuoteRequest;
  requestedWaterfall: WaterfallEvaluation;
  counterOffer: CounterOfferResult | null;
  buyerResponse: PublicQuoteProjection;
  buyerMessage: string;
  internalRationale: string;
  replayedFromIdempotency: boolean;
  faultInjected: FaultMode;
  engineMode: EngineMode;
  totalLatencyMs: number;
  totalTokensUsed: number;
  totalCostMicroUsd: number;
  trace: AgentTraceStep[];
  auditHeadHash: string;
}

export interface NegotiationSession {
  sessionId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  forkedFromSessionId: string | null;
  forkedFromTurn: number | null;
  skuId: string;
  tokensUsed: number;
  costMicroUsd: number;
  turns: NegotiationTurn[];
}

export interface SessionSummary {
  sessionId: string;
  title: string;
  skuId: string;
  turnCount: number;
  latestDecision: string | null;
  forkedFromSessionId: string | null;
  tokensUsed: number;
  costMicroUsd: number;
  updatedAt: string;
}

export interface EvaluateQuoteOutput {
  session: NegotiationSession;
  turn: NegotiationTurn;
  unprotectedComparison: {
    invoicePriceCents: number;
    pocketPriceCents: number;
    pocketMarginCents: number;
    pocketMarginBps: number;
    savedByFirewallCents: number;
  };
}

export interface ForkReplayOutput {
  forkedSession: NegotiationSession;
  replayedTurns: NegotiationTurn[];
  diffs: Array<{
    turnNumber: number;
    originalDecision: QuoteDecision;
    replayedDecision: QuoteDecision;
    originalPolicyVersion: number;
    replayedPolicyVersion: number;
    originalPocketMarginCents: number;
    replayedPocketMarginCents: number;
    originalPocketMarginBps: number;
    replayedPocketMarginBps: number;
    marginDeltaCents: number;
    decisionChanged: boolean;
  }>;
  totalMarginDeltaCents: number;
}

export interface AuditEntry {
  seq: number;
  timestamp: string;
  eventType: string;
  sessionId: string;
  policyVersion: number;
  summary: string;
  data: Record<string, unknown>;
  prevHash: string;
  entryHash: string;
}

export interface AuditVerificationResult {
  valid: boolean;
  totalEntries: number;
  brokenAtSeq: number | null;
  headHash: string;
}

export interface CircuitBreakerSnapshot {
  state: "closed" | "open" | "half-open";
  consecutiveFailures: number;
  failureThreshold: number;
  cooldownMs: number;
  openedAtMs: number | null;
  totalCalls: number;
  totalFailures: number;
  totalFallbacks: number;
  trippedCount: number;
}

export interface HealthResponse {
  status: string;
  service: string;
  uptimeSeconds: number;
  provider: LlmProviderName;
  liveLlmConfigured: boolean;
  policyVersion: number;
  floorMarginBps: number;
  autoApproveMarginBps: number;
  dealsEvaluated: number;
  dealsApproved: number;
  dealsBlocked: number;
  securityFlagsCount: number;
  totalMarginProtectedCents: number;
  activeSessions: number;
  auditEntries: number;
  auditValid: boolean;
  auditHeadHash: string;
  circuitBreaker: CircuitBreakerSnapshot;
}

export interface BenchSummary {
  generatedAt: string;
  iterations: number;
  totalElapsedMs: number;
  throughputOpsPerSec: number;
  latencyMs: {
    p50: number;
    p95: number;
    p99: number;
    max: number;
  };
  invariantsPassed: number;
  floorViolationsAfterSolve: number;
  marginProtectedTotalCents: number;
  auditChainEntriesVerified: number;
  auditChainValid: boolean;
}