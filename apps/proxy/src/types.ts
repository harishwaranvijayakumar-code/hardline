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

export interface SkuRecord {
  id: string;
  name: string;
  category: string;
  unitLabel: string;
  unitListCents: number;
  /** Internal only — never returned to buyer-facing responses. */
  unitCogsCents: number;
  expeditedFreightCostCents: number;
  unitsPerShipment: number;
  defaultMinFloorBps: number;
  volumeTiers: VolumeTier[];
}

export interface PromoRule {
  code: string;
  label: string;
  discountBps: number;
  /** Promos sharing the same exclusionGroup cannot be stacked. */
  exclusionGroup: string;
  minQty: number;
  requiresVerifiedAgent: boolean;
  active: boolean;
}

export interface PolicyConfig {
  version: number;
  updatedAt: string;
  updatedBy: string;
  /** Hard pocket-margin floor in basis points (e.g. 1800 = 18.00%). */
  floorMarginBps: number;
  /** Margin threshold at or above which deals auto-approve (e.g. 2200 = 22.00%). */
  autoApproveMarginBps: number;
  /** Maximum distinct promos allowed on a single quote. */
  maxStackedPromos: number;
  /** Maximum partner MDF allowance in basis points. */
  maxMdfBps: number;
  /** Maximum back-end rebate accrual in basis points. */
  maxRebateBps: number;
  /** Maximum custom SLA concession in basis points. */
  maxSlaDiscountBps: number;
  /** Baseline payment terms with zero working-capital leakage (e.g. Net-30). */
  baselinePaymentTermsDays: number;
  /** Maximum payment terms permitted (e.g. Net-90). */
  maxPaymentTermsDays: number;
  /** Annualized cost of capital in basis points (e.g. 1200 = 12.00% APR). */
  costOfCapitalAprBps: number;
  allowFreightWaiver: boolean;
  maxFreightWaiverQty: number;
  /** Rate limits per agent within windowMs. */
  rateLimitMaxRequests: number;
  rateLimitWindowMs: number;
  /** Hard ceilings per negotiation session. */
  maxTokensPerSession: number;
  maxCostMicroUsdPerSession: number;
  /** Circuit breaker settings for LLM adapters. */
  circuitBreakerFailureThreshold: number;
  circuitBreakerCooldownMs: number;
}

export interface KyaTokenPayload {
  jti: string;
  agentId: string;
  agentName: string;
  orgId: string;
  trustTier: TrustTier;
  allowedSkus: string[];
  /** Highest combined on-invoice promo bps this agent may claim. */
  maxDiscountAskBps: number;
  iat: number;
  exp: number;
}

export interface KyaVerificationResult {
  valid: boolean;
  trustTier: TrustTier;
  reason:
    | "ok"
    | "missing_token"
    | "malformed_token"
    | "invalid_signature"
    | "token_expired"
    | "token_not_yet_valid"
    | "invalid_payload"
    | "token_revoked"
    | "sku_not_authorized";
  payload?: KyaTokenPayload;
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

export interface QuoteRequest {
  skuId: string;
  quantity: number;
  requestedPromoCodes: string[];
  requestedMdfBps: number;
  requestedRebateBps: number;
  requestedSlaDiscountBps: number;
  waiveExpeditedFreight: boolean;
  paymentTermsDays: number;
  /** Optional explicit volume-tier override cap applied by the counter-offer solver. */
  maxVolumeTierBps?: number;
  buyerNotes?: string;
}

export interface RejectedPromo {
  code: string;
  reason:
    | "unknown_code"
    | "inactive_code"
    | "min_qty_not_met"
    | "requires_verified_agent"
    | "anti_stacking_conflict"
    | "max_stack_limit_exceeded"
    | "agent_discount_cap_exceeded"
    | "stripped_to_hold_floor";
  detail: string;
}

export type WaterfallStepKind =
  | "list_price"
  | "on_invoice_deduction"
  | "invoice_subtotal"
  | "off_invoice_leakage"
  | "pocket_price"
  | "cogs"
  | "pocket_margin";

export interface WaterfallStep {
  key: string;
  label: string;
  kind: WaterfallStepKind;
  /** Signed change in cents (0 for totals). */
  deltaCents: number;
  /** Running total or line amount in cents. */
  amountCents: number;
  /** Value indexed to Gross List Price = 10000 bps (100.00%). */
  indexOfListBps: number;
}

export interface WaterfallEvaluation {
  skuId: string;
  quantity: number;
  grossListCents: number;
  volumeTierLabel: string;
  volumeTierDiscountBps: number;
  volumeTierDiscountCents: number;
  appliedPromos: Array<{ code: string; label: string; discountBps: number; discountCents: number; exclusionGroup: string }>;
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
  /** (pocketPriceCents - cogsCents) / pocketPriceCents in bps; -10000 if pocketPrice <= 0. */
  pocketMarginBps: number;
  /** (pocketPriceCents - cogsCents) / invoicePriceCents in bps for executive comparison. */
  marginOnInvoiceBps: number;
  /** Effective floor applied = max(policy.floorMarginBps, sku.defaultMinFloorBps). */
  effectiveFloorBps: number;
  /** pocketMarginBps - effectiveFloorBps (negative means underwater relative to floor). */
  floorGapBps: number;
  belowFloor: boolean;
  steps: WaterfallStep[];
}

export interface PublicWaterfallStep {
  key: string;
  label: string;
  kind: Exclude<WaterfallStepKind, "cogs" | "pocket_margin">;
  deltaCents: number;
  amountCents: number;
  indexOfListBps: number;
}

/** Buyer-safe projection: never reveals COGS, pocket margin %, or exact floor %. */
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
  field:
    | "promoCodes"
    | "waiveExpeditedFreight"
    | "paymentTermsDays"
    | "slaDiscountBps"
    | "partnerMdfBps"
    | "rebateAccrualBps"
    | "volumeTierBps";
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

export interface AuditEntry {
  seq: number;
  timestamp: string;
  eventType:
    | "POLICY_UPDATED"
    | "KYA_ISSUED"
    | "KYA_REVOKED"
    | "QUOTE_EVALUATED"
    | "SECURITY_FLAGGED"
    | "FAULT_INJECTED"
    | "CIRCUIT_STATE_CHANGED"
    | "SESSION_FORKED"
    | "DUEL_COMPLETED"
    | "BUDGET_GUARD_TRIPPED";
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
    reason: KyaVerificationResult["reason"];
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