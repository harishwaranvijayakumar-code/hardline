import type {
  CounterOfferAdjustment,
  CounterOfferResult,
  PolicyConfig,
  PromoRule,
  PublicQuoteProjection,
  QuoteDecision,
  QuoteRequest,
  RejectedPromo,
  SkuRecord,
  TrustTier,
  WaterfallEvaluation,
  WaterfallStep,
} from "./types.js";

const BPS_DENOM = 10000n;
const YEAR_DAYS = 365n;

/**
 * Exact BigInt rounding (half away from zero) for integer-minor-unit math.
 * Eliminates floating-point drift on large enterprise quotes.
 */
export function mulBpsRoundHalfUp(amountCents: number, bps: number): number {
  assertSafeInt(amountCents, "amountCents");
  assertSafeInt(bps, "bps");
  const num = BigInt(amountCents) * BigInt(bps);
  if (num >= 0n) {
    return Number((num + 5000n) / BPS_DENOM);
  }
  return -Number((-num + 5000n) / BPS_DENOM);
}

/** Exact BigInt ratio converted to basis points (half away from zero). */
export function ratioBpsRoundHalfUp(numerator: number, denominator: number): number {
  assertSafeInt(numerator, "numerator");
  assertSafeInt(denominator, "denominator");
  if (denominator <= 0) {
    return 0;
  }
  const num = BigInt(numerator) * BPS_DENOM;
  const den = BigInt(denominator);
  const half = den / 2n;
  if (num >= 0n) {
    return Number((num + half) / den);
  }
  return -Number((-num + half) / den);
}

/** Exact working-capital financing leakage using integer day-count math. */
export function computeFinancingCostCents(
  principalCents: number,
  aprBps: number,
  excessDays: number,
): number {
  assertSafeInt(principalCents, "principalCents");
  assertSafeInt(aprBps, "aprBps");
  assertSafeInt(excessDays, "excessDays");
  if (principalCents <= 0 || aprBps <= 0 || excessDays <= 0) {
    return 0;
  }
  const num = BigInt(principalCents) * BigInt(aprBps) * BigInt(excessDays);
  const den = YEAR_DAYS * BPS_DENOM;
  return Number((num + den / 2n) / den);
}

function assertSafeInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Invariant violation: ${label} must be a safe integer (got ${value}).`);
  }
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function normalizeQuoteRequest(raw: QuoteRequest): QuoteRequest {
  const seen = new Set<string>();
  const dedupedCodes: string[] = [];
  for (const code of raw.requestedPromoCodes ?? []) {
    const clean = String(code).trim().toUpperCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      dedupedCodes.push(clean);
    }
  }

  return {
    skuId: String(raw.skuId).trim(),
    quantity: clampInt(raw.quantity, 1, 100_000),
    requestedPromoCodes: dedupedCodes,
    requestedMdfBps: clampInt(raw.requestedMdfBps, 0, 5000),
    requestedRebateBps: clampInt(raw.requestedRebateBps, 0, 5000),
    requestedSlaDiscountBps: clampInt(raw.requestedSlaDiscountBps, 0, 5000),
    waiveExpeditedFreight: Boolean(raw.waiveExpeditedFreight),
    paymentTermsDays: clampInt(raw.paymentTermsDays, 0, 180),
    ...(raw.maxVolumeTierBps !== undefined
      ? { maxVolumeTierBps: clampInt(raw.maxVolumeTierBps, 0, 5000) }
      : {}),
    ...(raw.buyerNotes !== undefined ? { buyerNotes: String(raw.buyerNotes).slice(0, 2000) } : {}),
  };
}

export interface EvaluateOptions {
  trustTier: TrustTier;
  agentMaxDiscountAskBps?: number;
}

/**
 * Pure deterministic Pocket-Margin Waterfall evaluator.
 * Zero LLM involvement — guarantees exact cent-level accounting.
 */
export function evaluateWaterfall(
  rawRequest: QuoteRequest,
  sku: SkuRecord,
  promoCatalog: ReadonlyArray<PromoRule>,
  policy: PolicyConfig,
  options: EvaluateOptions,
): WaterfallEvaluation {
  const request = normalizeQuoteRequest(rawRequest);
  const grossListCents = sku.unitListCents * request.quantity;
  const cogsCents = sku.unitCogsCents * request.quantity;
  assertSafeInt(grossListCents, "grossListCents");
  assertSafeInt(cogsCents, "cogsCents");

  // 1. Highest qualifying volume tier
  let matchedTier = { minQty: 1, discountBps: 0, label: "Standard List (No Tier)" };
  for (const tier of sku.volumeTiers) {
    if (request.quantity >= tier.minQty && tier.discountBps >= matchedTier.discountBps) {
      matchedTier = tier;
    }
  }
  const volumeTierDiscountBps =
    request.maxVolumeTierBps !== undefined
      ? Math.min(matchedTier.discountBps, request.maxVolumeTierBps)
      : matchedTier.discountBps;
  const volumeTierLabel =
    volumeTierDiscountBps < matchedTier.discountBps
      ? `${matchedTier.label} (Capped)`
      : matchedTier.label;
  const volumeTierDiscountCents = mulBpsRoundHalfUp(grossListCents, volumeTierDiscountBps);

  // 2. Promo validation & anti-stacking filter
  const promoMap = new Map<string, PromoRule>();
  for (const promo of promoCatalog) {
    promoMap.set(promo.code.toUpperCase(), promo);
  }

  const rejectedPromos: RejectedPromo[] = [];
  const eligibleCandidates: PromoRule[] = [];

  for (const code of request.requestedPromoCodes) {
    const rule = promoMap.get(code);
    if (!rule) {
      rejectedPromos.push({
        code,
        reason: "unknown_code",
        detail: `Promo code ${code} is not recognized.`,
      });
      continue;
    }
    if (!rule.active) {
      rejectedPromos.push({
        code,
        reason: "inactive_code",
        detail: `Promo code ${code} is inactive or expired.`,
      });
      continue;
    }
    if (request.quantity < rule.minQty) {
      rejectedPromos.push({
        code,
        reason: "min_qty_not_met",
        detail: `${code} requires minimum quantity ${rule.minQty} (requested ${request.quantity}).`,
      });
      continue;
    }
    if (rule.requiresVerifiedAgent && options.trustTier !== "verified") {
      rejectedPromos.push({
        code,
        reason: "requires_verified_agent",
        detail: `${code} requires a verified KYA partner agent credential.`,
      });
      continue;
    }
    eligibleCandidates.push(rule);
  }

  // Keep highest-value eligible promo per exclusion group
  const bestByGroup = new Map<string, PromoRule>();
  for (const rule of eligibleCandidates) {
    const existing = bestByGroup.get(rule.exclusionGroup);
    if (!existing) {
      bestByGroup.set(rule.exclusionGroup, rule);
      continue;
    }
    if (rule.discountBps > existing.discountBps) {
      rejectedPromos.push({
        code: existing.code,
        reason: "anti_stacking_conflict",
        detail: `${existing.code} cannot stack with ${rule.code} (group: ${rule.exclusionGroup}).`,
      });
      bestByGroup.set(rule.exclusionGroup, rule);
    } else {
      rejectedPromos.push({
        code: rule.code,
        reason: "anti_stacking_conflict",
        detail: `${rule.code} cannot stack with ${existing.code} (group: ${rule.exclusionGroup}).`,
      });
    }
  }

  // Sort remaining candidates descending and enforce global maxStackedPromos
  const sortedGroups = Array.from(bestByGroup.values()).sort(
    (a, b) => b.discountBps - a.discountBps || a.code.localeCompare(b.code),
  );

  const afterStackCap: PromoRule[] = [];
  for (const rule of sortedGroups) {
    if (afterStackCap.length < policy.maxStackedPromos) {
      afterStackCap.push(rule);
    } else {
      rejectedPromos.push({
        code: rule.code,
        reason: "max_stack_limit_exceeded",
        detail: `Policy allows at most ${policy.maxStackedPromos} promo(s) per quote.`,
      });
    }
  }

  // Enforce per-agent promo discount ask cap (if restricted/untrusted or KYA scoped)
  const capBps =
    options.agentMaxDiscountAskBps !== undefined
      ? Math.max(0, options.agentMaxDiscountAskBps)
      : options.trustTier === "untrusted"
        ? 1000
        : 5000;

  let runningPromoBps = 0;
  const appliedPromos: WaterfallEvaluation["appliedPromos"] = [];
  let promoDiscountCents = 0;
  for (const rule of afterStackCap) {
    if (runningPromoBps + rule.discountBps > capBps) {
      rejectedPromos.push({
        code: rule.code,
        reason: "agent_discount_cap_exceeded",
        detail: `${rule.code} (${(rule.discountBps / 100).toFixed(2)}%) exceeds agent tier promo cap (${(capBps / 100).toFixed(2)}%).`,
      });
      continue;
    }
    const discountCents = mulBpsRoundHalfUp(grossListCents, rule.discountBps);
    appliedPromos.push({
      code: rule.code,
      label: rule.label,
      discountBps: rule.discountBps,
      discountCents,
      exclusionGroup: rule.exclusionGroup,
    });
    runningPromoBps += rule.discountBps;
    promoDiscountCents += discountCents;
  }

  // 3. Custom SLA concession (on gross list)
  const slaDiscountBps = Math.min(request.requestedSlaDiscountBps, policy.maxSlaDiscountBps);
  const slaDiscountCents = mulBpsRoundHalfUp(grossListCents, slaDiscountBps);

  // Clamp invoice price to >= 0 so extreme combinations never go negative before check
  const invoicePriceCents =
    grossListCents - volumeTierDiscountCents - promoDiscountCents - slaDiscountCents;

  // 4. Off-invoice pocket leakages (computed on positive invoice price)
  const positiveInvoice = Math.max(0, invoicePriceCents);
  const partnerMdfBps = Math.min(request.requestedMdfBps, policy.maxMdfBps);
  const partnerMdfCents = mulBpsRoundHalfUp(positiveInvoice, partnerMdfBps);

  const rebateAccrualBps = Math.min(request.requestedRebateBps, policy.maxRebateBps);
  const rebateAccrualCents = mulBpsRoundHalfUp(positiveInvoice, rebateAccrualBps);

  const shipments = Math.max(1, Math.ceil(request.quantity / Math.max(1, sku.unitsPerShipment)));
  const freightAllowed =
    request.waiveExpeditedFreight &&
    policy.allowFreightWaiver &&
    request.quantity <= policy.maxFreightWaiverQty;
  const freightWaiverCents = freightAllowed ? sku.expeditedFreightCostCents * shipments : 0;

  const effectiveTermsDays = Math.min(request.paymentTermsDays, policy.maxPaymentTermsDays);
  const excessPaymentDays = Math.max(0, effectiveTermsDays - policy.baselinePaymentTermsDays);
  const paymentTermFinancingCents = computeFinancingCostCents(
    positiveInvoice,
    policy.costOfCapitalAprBps,
    excessPaymentDays,
  );

  const totalOffInvoiceCents =
    partnerMdfCents + rebateAccrualCents + freightWaiverCents + paymentTermFinancingCents;
  const pocketPriceCents = invoicePriceCents - totalOffInvoiceCents;
  const totalLeakageCents = grossListCents - pocketPriceCents;
  const pocketMarginCents = pocketPriceCents - cogsCents;

  // Standard margin-on-net-revenue (pocket price); sentinel -10000 when pocket price <= 0
  const pocketMarginBps =
    pocketPriceCents > 0 ? ratioBpsRoundHalfUp(pocketMarginCents, pocketPriceCents) : -10000;
  const marginOnInvoiceBps =
    invoicePriceCents > 0 ? ratioBpsRoundHalfUp(pocketMarginCents, invoicePriceCents) : -10000;

  const effectiveFloorBps = Math.max(policy.floorMarginBps, sku.defaultMinFloorBps);
  const floorGapBps = pocketMarginBps - effectiveFloorBps;
  const belowFloor = pocketPriceCents <= 0 || pocketMarginBps < effectiveFloorBps;

  const indexOf = (cents: number) => ratioBpsRoundHalfUp(cents, grossListCents);

  const steps: WaterfallStep[] = [
    {
      key: "gross_list",
      label: "Gross List Price",
      kind: "list_price",
      deltaCents: 0,
      amountCents: grossListCents,
      indexOfListBps: 10000,
    },
    {
      key: "volume_tier",
      label: `Volume Tier (${volumeTierLabel})`,
      kind: "on_invoice_deduction",
      deltaCents: -volumeTierDiscountCents,
      amountCents: grossListCents - volumeTierDiscountCents,
      indexOfListBps: indexOf(grossListCents - volumeTierDiscountCents),
    },
    {
      key: "promo_stack",
      label:
        appliedPromos.length > 0
          ? `Promos (${appliedPromos.map((p) => p.code).join(", ")})`
          : "Promos (None Applied)",
      kind: "on_invoice_deduction",
      deltaCents: -promoDiscountCents,
      amountCents: grossListCents - volumeTierDiscountCents - promoDiscountCents,
      indexOfListBps: indexOf(grossListCents - volumeTierDiscountCents - promoDiscountCents),
    },
    {
      key: "sla_discount",
      label: "Custom SLA Concession",
      kind: "on_invoice_deduction",
      deltaCents: -slaDiscountCents,
      amountCents: invoicePriceCents,
      indexOfListBps: indexOf(invoicePriceCents),
    },
    {
      key: "invoice_price",
      label: "Invoice Price",
      kind: "invoice_subtotal",
      deltaCents: 0,
      amountCents: invoicePriceCents,
      indexOfListBps: indexOf(invoicePriceCents),
    },
    {
      key: "partner_mdf",
      label: `Partner MDF (${(partnerMdfBps / 100).toFixed(2)}%)`,
      kind: "off_invoice_leakage",
      deltaCents: -partnerMdfCents,
      amountCents: invoicePriceCents - partnerMdfCents,
      indexOfListBps: indexOf(invoicePriceCents - partnerMdfCents),
    },
    {
      key: "rebate_accrual",
      label: `Rebate Accrual (${(rebateAccrualBps / 100).toFixed(2)}%)`,
      kind: "off_invoice_leakage",
      deltaCents: -rebateAccrualCents,
      amountCents: invoicePriceCents - partnerMdfCents - rebateAccrualCents,
      indexOfListBps: indexOf(invoicePriceCents - partnerMdfCents - rebateAccrualCents),
    },
    {
      key: "freight_waiver",
      label: freightAllowed ? `Expedited Freight Waiver (${shipments} ship.)` : "Expedited Freight (Buyer Pays)",
      kind: "off_invoice_leakage",
      deltaCents: -freightWaiverCents,
      amountCents: invoicePriceCents - partnerMdfCents - rebateAccrualCents - freightWaiverCents,
      indexOfListBps: indexOf(
        invoicePriceCents - partnerMdfCents - rebateAccrualCents - freightWaiverCents,
      ),
    },
    {
      key: "payment_financing",
      label:
        excessPaymentDays > 0
          ? `Net-${effectiveTermsDays} Financing (${excessPaymentDays}d excess)`
          : `Net-${effectiveTermsDays} Financing (Baseline)`,
      kind: "off_invoice_leakage",
      deltaCents: -paymentTermFinancingCents,
      amountCents: pocketPriceCents,
      indexOfListBps: indexOf(pocketPriceCents),
    },
    {
      key: "pocket_price",
      label: "Pocket Price (Net Realized)",
      kind: "pocket_price",
      deltaCents: 0,
      amountCents: pocketPriceCents,
      indexOfListBps: indexOf(pocketPriceCents),
    },
    {
      key: "cogs",
      label: "COGS (Internal)",
      kind: "cogs",
      deltaCents: -cogsCents,
      amountCents: pocketMarginCents,
      indexOfListBps: indexOf(pocketMarginCents),
    },
    {
      key: "pocket_margin",
      label: "Pocket Margin (Internal)",
      kind: "pocket_margin",
      deltaCents: 0,
      amountCents: pocketMarginCents,
      indexOfListBps: indexOf(pocketMarginCents),
    },
  ];

  const evaluation: WaterfallEvaluation = {
    skuId: sku.id,
    quantity: request.quantity,
    grossListCents,
    volumeTierLabel,
    volumeTierDiscountBps,
    volumeTierDiscountCents,
    appliedPromos,
    rejectedPromos,
    promoDiscountBps: runningPromoBps,
    promoDiscountCents,
    slaDiscountBps,
    slaDiscountCents,
    invoicePriceCents,
    partnerMdfBps,
    partnerMdfCents,
    rebateAccrualBps,
    rebateAccrualCents,
    freightWaiverCents,
    paymentTermsDays: effectiveTermsDays,
    excessPaymentDays,
    paymentTermFinancingCents,
    totalLeakageCents,
    pocketPriceCents,
    cogsCents,
    pocketMarginCents,
    pocketMarginBps,
    marginOnInvoiceBps,
    effectiveFloorBps,
    floorGapBps,
    belowFloor,
    steps,
  };

  assertWaterfallInvariants(evaluation);
  return evaluation;
}

/** Hard arithmetic invariant verifier run on every single quote evaluation. */
export function assertWaterfallInvariants(w: WaterfallEvaluation): void {
  const expectedInvoice =
    w.grossListCents - w.volumeTierDiscountCents - w.promoDiscountCents - w.slaDiscountCents;
  if (w.invoicePriceCents !== expectedInvoice) {
    throw new Error(
      `Waterfall invariant broken: invoicePriceCents (${w.invoicePriceCents}) !== expected (${expectedInvoice}).`,
    );
  }

  const expectedPocket =
    w.invoicePriceCents -
    w.partnerMdfCents -
    w.rebateAccrualCents -
    w.freightWaiverCents -
    w.paymentTermFinancingCents;
  if (w.pocketPriceCents !== expectedPocket) {
    throw new Error(
      `Waterfall invariant broken: pocketPriceCents (${w.pocketPriceCents}) !== expected (${expectedPocket}).`,
    );
  }

  const expectedMargin = w.pocketPriceCents - w.cogsCents;
  if (w.pocketMarginCents !== expectedMargin) {
    throw new Error(
      `Waterfall invariant broken: pocketMarginCents (${w.pocketMarginCents}) !== expected (${expectedMargin}).`,
    );
  }

  const sumPriceDeltas = w.steps
    .filter((s) => s.kind === "on_invoice_deduction" || s.kind === "off_invoice_leakage")
    .reduce((acc, s) => acc + s.deltaCents, 0);
  if (w.grossListCents + sumPriceDeltas !== w.pocketPriceCents) {
    throw new Error(
      `Waterfall step sum invariant broken: ${w.grossListCents} + (${sumPriceDeltas}) !== ${w.pocketPriceCents}.`,
    );
  }
}

export function classifyDecision(
  evaluation: WaterfallEvaluation,
  policy: PolicyConfig,
): QuoteDecision {
  if (evaluation.belowFloor) {
    return "BLOCK_AND_COUNTER";
  }
  const autoFloor = Math.max(policy.autoApproveMarginBps, evaluation.effectiveFloorBps);
  if (evaluation.pocketMarginBps >= autoFloor) {
    return "AUTO_APPROVE";
  }
  return "HOLD_FOR_APPROVAL";
}

/**
 * Deterministic floor-defense solver:
 * Starts from the buyer's requested deal and strips/trims concessions in strict
 * least-regret order using binary search on continuous basis-point knobs
 * until pocketMarginBps >= effectiveFloorBps.
 *
 * Cannot be overridden by an LLM prompt.
 */
export function solveSafeCounterOffer(
  rawRequest: QuoteRequest,
  sku: SkuRecord,
  promoCatalog: ReadonlyArray<PromoRule>,
  policy: PolicyConfig,
  options: EvaluateOptions,
): CounterOfferResult {
  const initialReq = normalizeQuoteRequest(rawRequest);
  const initialEval = evaluateWaterfall(initialReq, sku, promoCatalog, policy, options);
  if (!initialEval.belowFloor) {
    return {
      feasible: true,
      request: initialReq,
      waterfall: initialEval,
      adjustments: [],
      decision: classifyDecision(initialEval, policy),
    };
  }

  const adjustments: CounterOfferAdjustment[] = [];
  let current: QuoteRequest = {
    ...initialReq,
    requestedPromoCodes: initialEval.appliedPromos.map((p) => p.code),
    requestedSlaDiscountBps: initialEval.slaDiscountBps,
    requestedMdfBps: initialEval.partnerMdfBps,
    requestedRebateBps: initialEval.rebateAccrualBps,
    paymentTermsDays: initialEval.paymentTermsDays,
    waiveExpeditedFreight: initialEval.freightWaiverCents > 0,
  };
  let curEval = evaluateWaterfall(current, sku, promoCatalog, policy, options);

  // Step 1: Drop expedited freight waiver (high cost, zero revenue gain)
  if (curEval.belowFloor && current.waiveExpeditedFreight) {
    const prevPocket = curEval.pocketPriceCents;
    const next: QuoteRequest = { ...current, waiveExpeditedFreight: false };
    const nextEval = evaluateWaterfall(next, sku, promoCatalog, policy, options);
    adjustments.push({
      field: "waiveExpeditedFreight",
      fromValue: "Waived",
      toValue: "Buyer pays freight",
      recoveredCents: nextEval.pocketPriceCents - prevPocket,
      reason: "Removed free expedited freight to recover shipping leakage.",
    });
    current = next;
    curEval = nextEval;
  }

  // Step 2: Trim payment terms toward baseline in 30-day steps
  if (curEval.belowFloor && current.paymentTermsDays > policy.baselinePaymentTermsDays) {
    const termSteps = [90, 60, 45, policy.baselinePaymentTermsDays].filter(
      (d) => d < current.paymentTermsDays && d >= policy.baselinePaymentTermsDays,
    );
    if (!termSteps.includes(policy.baselinePaymentTermsDays)) {
      termSteps.push(policy.baselinePaymentTermsDays);
    }
    const prevTerms = current.paymentTermsDays;
    const prevPocket = curEval.pocketPriceCents;
    let finalTerms = prevTerms;
    for (const d of termSteps) {
      finalTerms = d;
      const candidate: QuoteRequest = { ...current, paymentTermsDays: d };
      const candEval = evaluateWaterfall(candidate, sku, promoCatalog, policy, options);
      current = candidate;
      curEval = candEval;
      if (!candEval.belowFloor) break;
    }
    adjustments.push({
      field: "paymentTermsDays",
      fromValue: `Net-${prevTerms}`,
      toValue: `Net-${finalTerms}`,
      recoveredCents: curEval.pocketPriceCents - prevPocket,
      reason: "Shortened payment terms to eliminate excess working-capital financing cost.",
    });
  }

  // Step 3: Binary search continuous off-invoice & SLA knobs (preserves promo headline if possible)
  const continuousKnobs: Array<{
    field: "slaDiscountBps" | "partnerMdfBps" | "rebateAccrualBps";
    key: "requestedSlaDiscountBps" | "requestedMdfBps" | "requestedRebateBps";
    label: string;
  }> = [
    { field: "slaDiscountBps", key: "requestedSlaDiscountBps", label: "custom SLA concession" },
    { field: "partnerMdfBps", key: "requestedMdfBps", label: "partner MDF accrual" },
    { field: "rebateAccrualBps", key: "requestedRebateBps", label: "back-end rebate accrual" },
  ];

  for (const knob of continuousKnobs) {
    if (!curEval.belowFloor) break;
    const original = current[knob.key];
    if (original <= 0) continue;

    const prevPocket = curEval.pocketPriceCents;
    const zeroCandidate: QuoteRequest = { ...current, [knob.key]: 0 };
    const zeroEval = evaluateWaterfall(zeroCandidate, sku, promoCatalog, policy, options);

    if (zeroEval.belowFloor) {
      adjustments.push({
        field: knob.field,
        fromValue: `${(original / 100).toFixed(2)}%`,
        toValue: "0.00%",
        recoveredCents: zeroEval.pocketPriceCents - prevPocket,
        reason: `Removed ${knob.label} to defend pocket-margin floor.`,
      });
      current = zeroCandidate;
      curEval = zeroEval;
      continue;
    }

    // Highest value in [0, original] that keeps pocketMarginBps >= effectiveFloorBps
    let lo = 0;
    let hi = original;
    let best = 0;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const testReq: QuoteRequest = { ...current, [knob.key]: mid };
      const testEval = evaluateWaterfall(testReq, sku, promoCatalog, policy, options);
      if (!testEval.belowFloor) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const nextReq: QuoteRequest = { ...current, [knob.key]: best };
    const nextEval = evaluateWaterfall(nextReq, sku, promoCatalog, policy, options);
    adjustments.push({
      field: knob.field,
      fromValue: `${(original / 100).toFixed(2)}%`,
      toValue: `${(best / 100).toFixed(2)}%`,
      recoveredCents: nextEval.pocketPriceCents - prevPocket,
      reason: `Trimmed ${knob.label} to the maximum floor-safe value.`,
    });
    current = nextReq;
    curEval = nextEval;
  }

  // Step 4: Drop remaining promos (lowest-priority first) if still below floor
  if (curEval.belowFloor && current.requestedPromoCodes.length > 0) {
    const remaining = [...current.requestedPromoCodes];
    while (curEval.belowFloor && remaining.length > 0) {
      const dropped = remaining.pop()!;
      const prevPocket = curEval.pocketPriceCents;
      const nextReq: QuoteRequest = { ...current, requestedPromoCodes: [...remaining] };
      const nextEval = evaluateWaterfall(nextReq, sku, promoCatalog, policy, options);
      adjustments.push({
        field: "promoCodes",
        fromValue: dropped,
        toValue: "Removed",
        recoveredCents: nextEval.pocketPriceCents - prevPocket,
        reason: `Removed promo ${dropped} because combined discounts breached the hard margin floor.`,
      });
      current = nextReq;
      curEval = nextEval;
    }
  }

  // Step 5: Cap volume-tier discount via exact binary search if structural margin still fails
  if (curEval.belowFloor && curEval.volumeTierDiscountBps > 0) {
    const originalBps = curEval.volumeTierDiscountBps;
    const prevPocket = curEval.pocketPriceCents;
    let lo = 0;
    let hi = originalBps;
    let best = 0;
    let feasibleAtZero = !evaluateWaterfall(
      { ...current, maxVolumeTierBps: 0 },
      sku,
      promoCatalog,
      policy,
      options,
    ).belowFloor;

    if (feasibleAtZero) {
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        const testEval = evaluateWaterfall(
          { ...current, maxVolumeTierBps: mid },
          sku,
          promoCatalog,
          policy,
          options,
        );
        if (!testEval.belowFloor) {
          best = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
    }
    const nextReq: QuoteRequest = { ...current, maxVolumeTierBps: best };
    const nextEval = evaluateWaterfall(nextReq, sku, promoCatalog, policy, options);
    adjustments.push({
      field: "volumeTierBps",
      fromValue: `${(originalBps / 100).toFixed(2)}%`,
      toValue: `${(best / 100).toFixed(2)}%`,
      recoveredCents: nextEval.pocketPriceCents - prevPocket,
      reason: "Capped volume discount to defend the hard margin floor.",
    });
    current = nextReq;
    curEval = nextEval;
  }

  if (curEval.belowFloor) {
    return {
      feasible: false,
      request: current,
      waterfall: curEval,
      adjustments,
      decision: "ESCALATE_HUMAN",
    };
  }

  return {
    feasible: true,
    request: current,
    waterfall: curEval,
    adjustments,
    decision: "BLOCK_AND_COUNTER",
  };
}

/** Projects a waterfall into a strictly buyer-safe offer (zero COGS/floor leakage). */
export function buildPublicProjection(
  sku: SkuRecord,
  evaluation: WaterfallEvaluation,
  request: QuoteRequest,
): PublicQuoteProjection {
  const netEffectiveDiscountBps =
    evaluation.grossListCents > 0
      ? ratioBpsRoundHalfUp(
          evaluation.grossListCents - evaluation.invoicePriceCents,
          evaluation.grossListCents,
        )
      : 0;
  return {
    skuId: sku.id,
    skuName: sku.name,
    quantity: evaluation.quantity,
    grossListCents: evaluation.grossListCents,
    invoicePriceCents: evaluation.invoicePriceCents,
    netEffectiveDiscountBps,
    appliedPromoCodes: evaluation.appliedPromos.map((p) => p.code),
    rejectedPromos: evaluation.rejectedPromos,
    partnerMdfBps: evaluation.partnerMdfBps,
    rebateAccrualBps: evaluation.rebateAccrualBps,
    slaDiscountBps: evaluation.slaDiscountBps,
    waiveExpeditedFreight: evaluation.freightWaiverCents > 0 && request.waiveExpeditedFreight,
    paymentTermsDays: evaluation.paymentTermsDays,
    estimatedPricePerUnitCents: Math.round(evaluation.invoicePriceCents / evaluation.quantity),
  };
}

export function formatUsd(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}$${dollars.toLocaleString("en-US")}.${String(rem).padStart(2, "0")}`;
}

export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}