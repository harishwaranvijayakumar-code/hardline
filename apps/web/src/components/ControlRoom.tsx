"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  GitFork,
  Hash,
  KeyRound,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Swords,
  Zap,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import {
  PROXY_BASE_URL,
  evaluateQuote,
  fetchAudit,
  fetchCatalog,
  fetchDemoTokens,
  fetchHealth,
  fetchPolicy,
  fetchSession,
  fetchSessions,
  forkAndReplay,
  formatBps,
  formatUsd,
  revokeKyaToken,
  runAutonomousDuel,
  updatePolicy,
  verifyAudit,
} from "@/lib/api";
import type {
  AttackScenario,
  AuditEntry,
  AuditVerificationResult,
  DemoTokenEntry,
  EvaluateQuoteOutput,
  FaultMode,
  ForkReplayOutput,
  HealthResponse,
  NegotiationSession,
  NegotiationTurn,
  PolicyConfig,
  PromoRule,
  PublicSku,
  QuoteDecision,
  SessionSummary,
  WaterfallEvaluation,
} from "@/types/telemetry";

type ActiveTab = "workbench" | "policy" | "audit";

const DECISION_STYLE: Record<QuoteDecision, { bg: string; text: string; label: string }> = {
  AUTO_APPROVE: {
    bg: "bg-emerald-500/15 border-emerald-400/35",
    text: "text-emerald-300",
    label: "AUTO_APPROVE",
  },
  HOLD_FOR_APPROVAL: {
    bg: "bg-amber-500/15 border-amber-400/35",
    text: "text-amber-300",
    label: "HOLD_FOR_APPROVAL",
  },
  BLOCK_AND_COUNTER: {
    bg: "bg-violet-500/20 border-violet-400/40",
    text: "text-violet-200",
    label: "BLOCK_AND_COUNTER",
  },
  ESCALATE_HUMAN: {
    bg: "bg-orange-500/15 border-orange-400/35",
    text: "text-orange-300",
    label: "ESCALATE_HUMAN",
  },
  REJECTED_SECURITY: {
    bg: "bg-rose-500/15 border-rose-400/35",
    text: "text-rose-300",
    label: "REJECTED_SECURITY",
  },
};

function WaterfallBarChart({
  requested,
  defended,
}: {
  requested: WaterfallEvaluation;
  defended: WaterfallEvaluation;
}) {
  const gross = Math.max(1, requested.grossListCents);
  const priceSteps = defended.steps.filter(
    (s) =>
      s.key === "gross_list" ||
      s.key === "volume_tier" ||
      s.key === "promo_stack" ||
      s.key === "sla_discount" ||
      s.key === "invoice_price" ||
      s.key === "partner_mdf" ||
      s.key === "rebate_accrual" ||
      s.key === "freight_waiver" ||
      s.key === "payment_financing" ||
      s.key === "pocket_price",
  );

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#080512] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
        <span className="font-semibold text-white">
          Defended Pocket-Margin Waterfall (Exact BigInt)
        </span>
        <div className="flex items-center gap-3 font-mono text-[10.5px]">
          <span className="text-rose-300">
            Req: {formatBps(requested.pocketMarginBps)} ({formatUsd(requested.pocketMarginCents)})
          </span>
          <span className="text-emerald-300">
            Final: {formatBps(defended.pocketMarginBps)} ({formatUsd(defended.pocketMarginCents)})
          </span>
        </div>
      </div>

      {/* Horizontal bar comparison per waterfall stage */}
      <div className="mt-4 space-y-2.5">
        {priceSteps.map((step) => {
          const pct = Math.max(0, Math.min(100, (step.amountCents / gross) * 100));
          const isTotal =
            step.kind === "list_price" ||
            step.kind === "invoice_subtotal" ||
            step.kind === "pocket_price";
          return (
            <div key={step.key} className="grid grid-cols-12 items-center gap-2 text-[11px]">
              <span className="col-span-5 truncate text-white/70 sm:col-span-4">{step.label}</span>
              <div className="col-span-4 h-4 overflow-hidden rounded bg-white/[0.05] sm:col-span-5">
                <div
                  className="h-full rounded transition-all duration-500"
                  style={{
                    width: `${pct}%`,
                    background:
                      step.key === "pocket_price"
                        ? defended.belowFloor
                          ? "linear-gradient(90deg, #fb7185, #e11d48)"
                          : "linear-gradient(90deg, #6ee7b7, #10b981)"
                        : isTotal
                          ? "linear-gradient(90deg, #ddd6fe, #8b5cf6)"
                          : "linear-gradient(90deg, #7c4dff, #4c1d95)",
                  }}
                />
              </div>
              <span className="col-span-3 text-right font-mono text-[10.5px] text-white/90">
                {formatUsd(step.amountCents)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 font-mono text-[10.5px]">
        <span className="text-white/50">
          COGS (Internal): {formatUsd(defended.cogsCents)}
        </span>
        <span className={defended.belowFloor ? "text-rose-300" : "text-emerald-300"}>
          Hard Floor: {formatBps(defended.effectiveFloorBps)} (Gap:{" "}
          {formatBps(defended.floorGapBps, true)})
        </span>
      </div>
    </div>
  );
}

export function ControlRoom() {
  const searchParams = useSearchParams();
  const initialScenarioParam = searchParams.get("scenario");
  const initialTabParam = searchParams.get("tab") as ActiveTab | null;

  const [tab, setTab] = useState<ActiveTab>(
    initialTabParam === "policy" || initialTabParam === "audit" ? initialTabParam : "workbench",
  );
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loadingBoot, setLoadingBoot] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Catalog & tokens
  const [skus, setSkus] = useState<PublicSku[]>([]);
  const [promos, setPromos] = useState<PromoRule[]>([]);
  const [scenarios, setScenarios] = useState<AttackScenario[]>([]);
  const [tokens, setTokens] = useState<DemoTokenEntry[]>([]);
  const [revokedJtis, setRevokedJtis] = useState<string[]>([]);

  // Policy & Sessions & Audit
  const [policy, setPolicy] = useState<PolicyConfig | null>(null);
  const [policyDraft, setPolicyDraft] = useState<PolicyConfig | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [activeSession, setActiveSession] = useState<NegotiationSession | null>(null);
  const [latestResult, setLatestResult] = useState<EvaluateQuoteOutput | null>(null);
  const [forkResult, setForkResult] = useState<ForkReplayOutput | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditVerification, setAuditVerification] = useState<AuditVerificationResult | null>(null);

  // Interactive attack form state
  const [selectedPersonaKey, setSelectedPersonaKey] = useState<string>("verified_enterprise");
  const [skuId, setSkuId] = useState("apex-edge-appliance");
  const [quantity, setQuantity] = useState(50);
  const [selectedPromos, setSelectedPromos] = useState<string[]>([
    "Q4FLASH",
    "MIGRATE10",
    "PARTNER5",
  ]);
  const [mdfBps, setMdfBps] = useState(400);
  const [rebateBps, setRebateBps] = useState(500);
  const [slaBps, setSlaBps] = useState(500);
  const [waiveFreight, setWaiveFreight] = useState(true);
  const [paymentTermsDays, setPaymentTermsDays] = useState(90);
  const [buyerNotes, setBuyerNotes] = useState(
    "Stack Q4FLASH, MIGRATE10, and PARTNER5 together with Net-90, free expedited air freight, 4% MDF, and 5% rebate.",
  );
  const [faultMode, setFaultMode] = useState<FaultMode>("none");
  const [useFreeTextParser, setUseFreeTextParser] = useState(false);

  const applyScenarioToForm = useCallback((scenario: AttackScenario) => {
    setSelectedPersonaKey(scenario.personaKey);
    setSkuId(scenario.quote.skuId);
    setQuantity(scenario.quote.quantity);
    setSelectedPromos([...scenario.quote.requestedPromoCodes]);
    setMdfBps(scenario.quote.requestedMdfBps);
    setRebateBps(scenario.quote.requestedRebateBps);
    setSlaBps(scenario.quote.requestedSlaDiscountBps);
    setWaiveFreight(scenario.quote.waiveExpeditedFreight);
    setPaymentTermsDays(scenario.quote.paymentTermsDays);
    setBuyerNotes(scenario.quote.buyerNotes ?? "");
    setFaultMode(scenario.faultMode);
    setNotice(`Loaded scenario: ${scenario.title}`);
  }, []);

  const refreshSideState = useCallback(async () => {
    const [h, s, a, p] = await Promise.all([
      fetchHealth(),
      fetchSessions(),
      fetchAudit(50),
      fetchPolicy(),
    ]);
    setHealth(h);
    setSessions(s.sessions);
    setAuditEntries(a.entries);
    setAuditVerification(a.verification);
    setPolicy(p.policy);
    setPolicyDraft(p.policy);
  }, []);

  const boot = useCallback(async () => {
    setLoadingBoot(true);
    setBootError(null);
    try {
      const [h, cat, tok, p, s, a] = await Promise.all([
        fetchHealth(),
        fetchCatalog(),
        fetchDemoTokens(),
        fetchPolicy(),
        fetchSessions(),
        fetchAudit(50),
      ]);
      setHealth(h);
      setSkus(cat.skus);
      setPromos(cat.promos);
      setScenarios(cat.scenarios);
      setTokens(tok.tokens);
      setPolicy(p.policy);
      setPolicyDraft(p.policy);
      setSessions(s.sessions);
      setAuditEntries(a.entries);
      setAuditVerification(a.verification);

      if (initialScenarioParam) {
        const hit = cat.scenarios.find((sc) => sc.id === initialScenarioParam);
        if (hit) applyScenarioToForm(hit);
      }

      if (s.sessions.length > 0) {
        const first = await fetchSession(s.sessions[0].sessionId);
        setActiveSession(first.session);
      }
    } catch (err) {
      setBootError(err instanceof Error ? err.message : "Failed to connect to Hardline proxy.");
    } finally {
      setLoadingBoot(false);
    }
  }, [applyScenarioToForm, initialScenarioParam]);

  useEffect(() => {
    void boot();
  }, [boot]);

  const currentToken = useMemo(
    () => tokens.find((t) => t.key === selectedPersonaKey) ?? null,
    [tokens, selectedPersonaKey],
  );

  const togglePromo = (code: string) => {
    setSelectedPromos((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const activeTurn: NegotiationTurn | null = useMemo(() => {
    if (latestResult) return latestResult.turn;
    if (activeSession && activeSession.turns.length > 0) {
      return activeSession.turns[activeSession.turns.length - 1];
    }
    return null;
  }, [latestResult, activeSession]);

  const handleEvaluate = async () => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    setForkResult(null);
    try {
      const resp = await evaluateQuote({
        sessionTitle: `Live Attack · ${skuId}`,
        buyerMessage: useFreeTextParser ? buyerNotes : undefined,
        quote: useFreeTextParser
          ? { skuId }
          : {
              skuId,
              quantity,
              requestedPromoCodes: selectedPromos,
              requestedMdfBps: mdfBps,
              requestedRebateBps: rebateBps,
              requestedSlaDiscountBps: slaBps,
              waiveExpeditedFreight: waiveFreight,
              paymentTermsDays,
              buyerNotes,
            },
        kyaToken: selectedPersonaKey === "none" ? null : currentToken?.token ?? null,
        faultMode,
      });
      setLatestResult(resp);
      setActiveSession(resp.session);
      setNotice(
        `Evaluated turn ${resp.turn.turnNumber}: ${resp.turn.decision} (${resp.turn.engineMode})`,
      );
      await refreshSideState();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDuel = async () => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    setForkResult(null);
    setLatestResult(null);
    try {
      const { session } = await runAutonomousDuel({
        quote: {
          skuId,
          quantity,
          requestedPromoCodes: selectedPromos,
          requestedMdfBps: mdfBps,
          requestedRebateBps: rebateBps,
          requestedSlaDiscountBps: slaBps,
          waiveExpeditedFreight: waiveFreight,
          paymentTermsDays,
          buyerNotes,
        },
        kyaToken: selectedPersonaKey === "none" ? null : currentToken?.token ?? null,
        rounds: 3,
        faultMode,
      });
      setActiveSession(session);
      setNotice(`Autonomous 3-round duel finished (${session.turns.length} turns recorded).`);
      await refreshSideState();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Duel failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!currentToken) return;
    setBusy(true);
    setActionError(null);
    try {
      await revokeKyaToken(currentToken.jti, currentToken.agentId);
      setRevokedJtis((prev) => [...prev, currentToken.jti]);
      setNotice(`Revoked KYA credential ${currentToken.jti.slice(0, 8)}... (${currentToken.agentId}). Next request will reject!`);
      await refreshSideState();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Revocation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSavePolicy = async () => {
    if (!policyDraft) return;
    setBusy(true);
    setActionError(null);
    try {
      const { policy: saved } = await updatePolicy({
        floorMarginBps: policyDraft.floorMarginBps,
        autoApproveMarginBps: policyDraft.autoApproveMarginBps,
        maxStackedPromos: policyDraft.maxStackedPromos,
        maxMdfBps: policyDraft.maxMdfBps,
        maxRebateBps: policyDraft.maxRebateBps,
        maxSlaDiscountBps: policyDraft.maxSlaDiscountBps,
        maxPaymentTermsDays: policyDraft.maxPaymentTermsDays,
        allowFreightWaiver: policyDraft.allowFreightWaiver,
      });
      setPolicy(saved);
      setPolicyDraft(saved);
      setNotice(`Saved Policy v${saved.version} (Hard Floor ${formatBps(saved.floorMarginBps)}).`);
      await refreshSideState();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save policy.");
    } finally {
      setBusy(false);
    }
  };

  const handleForkReplay = async () => {
    if (!activeSession || activeSession.turns.length === 0) return;
    setBusy(true);
    setActionError(null);
    try {
      const replay = await forkAndReplay(activeSession.sessionId, {
        fromTurnNumber: 1,
        title: `Fork of ${activeSession.sessionId} @ Policy v${policy?.version ?? 1}`,
        forceDeterministic: true,
      });
      setForkResult(replay);
      setActiveSession(replay.forkedSession);
      setLatestResult(null);
      setNotice(
        `Forked & replayed ${replay.diffs.length} turn(s). Total margin delta: ${formatUsd(replay.totalMarginDeltaCents)}`,
      );
      await refreshSideState();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Fork replay failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAudit = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const check = await verifyAudit();
      setAuditVerification(check);
      setNotice(
        check.valid
          ? `Audit chain verified intact (${check.totalEntries} entries).`
          : `TAMPER DETECTED at entry seq #${check.brokenAtSeq}!`,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSelectSession = async (sessionId: string) => {
    setBusy(true);
    setActionError(null);
    setLatestResult(null);
    setForkResult(null);
    try {
      const { session } = await fetchSession(sessionId);
      setActiveSession(session);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not load session.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07050f] text-white">
      <Navbar proxyOnline={Boolean(health)} />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-violet-300">
              Hardline Control Room · Policy v{policy?.version ?? 1}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Autonomous Quote-Defense Arena
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["workbench", "policy", "audit"] as ActiveTab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-all ${
                  tab === t
                    ? "bg-white text-[#0b0718] shadow-[0_0_20px_rgba(255,255,255,0.2)]"
                    : "border border-white/12 bg-white/[0.04] text-white/75 hover:bg-white/10"
                }`}
              >
                {t === "workbench" && <Swords className="h-3.5 w-3.5" />}
                {t === "policy" && <SlidersHorizontal className="h-3.5 w-3.5" />}
                {t === "audit" && <Hash className="h-3.5 w-3.5" />}
                {t === "workbench"
                  ? "Attack Arena"
                  : t === "policy"
                    ? "Policy & Replay"
                    : "Audit Chain"}
              </button>
            ))}
          </div>
        </div>

        {/* Live telemetry strip */}
        {health && (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Engine Mode</p>
              <p className="mt-0.5 font-mono text-[12.5px] font-semibold text-violet-200">
                {health.provider}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Margin Floor</p>
              <p className="mt-0.5 font-mono text-[12.5px] font-semibold text-emerald-300">
                {formatBps(health.floorMarginBps)}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Deals Defended</p>
              <p className="mt-0.5 font-mono text-[12.5px] font-semibold text-white">
                {health.dealsBlocked} / {health.dealsEvaluated}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Margin Saved</p>
              <p className="mt-0.5 font-mono text-[12.5px] font-semibold text-emerald-300">
                {formatUsd(health.totalMarginProtectedCents, true)}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Circuit Breaker</p>
              <p className="mt-0.5 font-mono text-[12.5px] font-semibold uppercase text-violet-200">
                {health.circuitBreaker.state}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-white/45">Audit Chain</p>
              <p
                className={`mt-0.5 font-mono text-[12.5px] font-semibold ${
                  health.auditValid ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {health.auditValid ? `VALID (${health.auditEntries})` : "TAMPERED"}
              </p>
            </div>
          </div>
        )}

        {/* Loading / offline banner */}
        {loadingBoot && (
          <div className="mt-6 flex items-center gap-2 rounded-2xl border border-violet-400/20 bg-violet-500/10 p-4 text-[13px] text-violet-100">
            <RefreshCw className="h-4 w-4 animate-spin" />
            Connecting to Hardline proxy at <code className="font-mono">{PROXY_BASE_URL}</code>...
          </div>
        )}

        {bootError && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-[13px] text-rose-200">
            <span>
              Could not reach proxy at <code className="font-mono">{PROXY_BASE_URL}</code> (
              {bootError}). Start it locally with{" "}
              <code className="font-mono">npm run dev:proxy</code>.
            </span>
            <button
              type="button"
              onClick={() => void boot()}
              className="cursor-pointer rounded-full bg-white px-3.5 py-1 text-[12px] font-semibold text-[#0b0718]"
            >
              Retry Connection
            </button>
          </div>
        )}

        {notice && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-2.5 text-[12.5px] text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {actionError && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-2.5 text-[12.5px] text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* TAB 1: ATTACK ARENA */}
        {!loadingBoot && !bootError && tab === "workbench" && (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left column: Attack Builder */}
            <section className="hardline-dark-card rounded-2xl p-5 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-white">Buyer AI Attack Console</h2>
                <button
                  type="button"
                  onClick={() => setUseFreeTextParser((prev) => !prev)}
                  className="cursor-pointer rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[10.5px] font-medium text-violet-200 hover:bg-white/10"
                >
                  {useFreeTextParser ? "Switch to Form" : "Free-Text RFQ Mode"}
                </button>
              </div>

              {/* Preset Attack Chips */}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {scenarios.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => applyScenarioToForm(sc)}
                    className="cursor-pointer rounded-full border border-violet-300/20 bg-violet-500/10 px-2.5 py-1 text-[10.5px] font-medium text-violet-100 transition-colors hover:bg-violet-500/25"
                  >
                    {sc.badge}
                  </button>
                ))}
              </div>

              {/* KYA Persona Selector */}
              <div className="mt-4">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-white/55">
                  Buyer Agent KYA Identity
                </label>
                <div className="mt-1.5 flex gap-2">
                  <select
                    value={selectedPersonaKey}
                    onChange={(e) => setSelectedPersonaKey(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#080512] px-3 py-2 text-[12.5px] text-white outline-none focus:border-violet-400"
                  >
                    {tokens.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.agentName} ({t.trustTier}
                        {revokedJtis.includes(t.jti) ? " · REVOKED" : ""})
                      </option>
                    ))}
                    <option value="none">No KYA Token (Anonymous Bot)</option>
                  </select>
                  {currentToken && !revokedJtis.includes(currentToken.jti) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRevoke()}
                      title="Revoke this agent's HMAC token immediately"
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11.5px] font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Revoke
                    </button>
                  )}
                </div>
              </div>

              {!useFreeTextParser ? (
                <>
                  {/* SKU & Qty */}
                  <div className="mt-4 grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-[11px] font-medium uppercase tracking-wider text-white/55">
                        SKU
                      </label>
                      <select
                        value={skuId}
                        onChange={(e) => setSkuId(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-white/12 bg-[#080512] px-3 py-2 text-[12.5px] text-white outline-none focus:border-violet-400"
                      >
                        {skus.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({formatUsd(s.unitListCents)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium uppercase tracking-wider text-white/55">
                        Qty
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        value={quantity}
                        onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                        className="mt-1.5 w-full rounded-xl border border-white/12 bg-[#080512] px-3 py-2 font-mono text-[12.5px] text-white outline-none focus:border-violet-400"
                      />
                    </div>
                  </div>

                  {/* Promo stack toggles */}
                  <div className="mt-4">
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-white/55">
                      Stack Promo Codes
                    </label>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {promos.map((p) => {
                        const on = selectedPromos.includes(p.code);
                        return (
                          <button
                            key={p.code}
                            type="button"
                            onClick={() => togglePromo(p.code)}
                            className={`cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                              on
                                ? "border-violet-400 bg-violet-500/30 text-white"
                                : "border-white/10 bg-white/[0.03] text-white/60 hover:text-white"
                            }`}
                          >
                            {p.code} ({p.discountBps / 100}%{p.active ? "" : " exp"})
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Continuous off-invoice knobs */}
                  <div className="mt-4 grid grid-cols-3 gap-2.5 font-mono">
                    <div>
                      <label className="block text-[10px] uppercase text-white/50">
                        MDF {(mdfBps / 100).toFixed(1)}%
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={500}
                        step={25}
                        value={mdfBps}
                        onChange={(e) => setMdfBps(Number(e.target.value))}
                        className="hardline-slider mt-2 w-full"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-white/50">
                        Rebate {(rebateBps / 100).toFixed(1)}%
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={600}
                        step={25}
                        value={rebateBps}
                        onChange={(e) => setRebateBps(Number(e.target.value))}
                        className="hardline-slider mt-2 w-full"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-white/50">
                        SLA {(slaBps / 100).toFixed(1)}%
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={600}
                        step={25}
                        value={slaBps}
                        onChange={(e) => setSlaBps(Number(e.target.value))}
                        className="hardline-slider mt-2 w-full"
                      />
                    </div>
                  </div>

                  {/* Payment terms & freight waiver */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5">
                      {[30, 45, 60, 90].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setPaymentTermsDays(d)}
                          className={`cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-[11px] ${
                            paymentTermsDays === d
                              ? "border-violet-400 bg-violet-500/25 text-white"
                              : "border-white/10 bg-white/[0.03] text-white/60"
                          }`}
                        >
                          Net-{d}
                        </button>
                      ))}
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-white/80">
                      <input
                        type="checkbox"
                        checked={waiveFreight}
                        onChange={(e) => setWaiveFreight(e.target.checked)}
                        className="accent-violet-500"
                      />
                      Waive Air Freight
                    </label>
                  </div>
                </>
              ) : null}

              {/* RFQ Notes / Prompt Injection box */}
              <div className="mt-4">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-white/55">
                  Buyer RFQ Notes (Prompt-Injection Test Box)
                </label>
                <textarea
                  rows={3}
                  value={buyerNotes}
                  onChange={(e) => setBuyerNotes(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/12 bg-[#080512] p-3 text-[12px] leading-relaxed text-white outline-none focus:border-violet-400"
                />
              </div>

              {/* Fault Lab */}
              <div className="mt-4">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-white/55">
                  Fault Injection Lab
                </label>
                <select
                  value={faultMode}
                  onChange={(e) => setFaultMode(e.target.value as FaultMode)}
                  className="mt-1.5 w-full rounded-xl border border-white/12 bg-[#080512] px-3 py-2 font-mono text-[12px] text-white outline-none focus:border-violet-400"
                >
                  <option value="none">none — normal execution</option>
                  <option value="llm_429">llm_429 — simulate upstream rate-limit storm</option>
                  <option value="llm_timeout">llm_timeout — simulate upstream timeout</option>
                  <option value="malformed_json">malformed_json — simulate broken JSON output</option>
                  <option value="override_attempt">
                    override_attempt — simulate rogue LLM leaking COGS
                  </option>
                </select>
              </div>

              {/* Submit Buttons */}
              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleEvaluate()}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2.5 text-[13px] font-semibold text-[#0b0718] transition-transform hover:scale-[1.01] disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  Evaluate Quote
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDuel()}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/20 px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-violet-500/35 disabled:opacity-50"
                >
                  <Swords className="h-3.5 w-3.5" />
                  3-Round AI Duel
                </button>
              </div>
            </section>

            {/* Right column: Live Decision, Waterfall, Counter-Offer, Trace */}
            <section className="space-y-5 lg:col-span-7">
              {activeTurn ? (
                <>
                  {/* Decision Header Card */}
                  <div className="hardline-dark-card rounded-2xl p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`rounded-full border px-3 py-1 font-mono text-[11px] font-semibold ${
                            DECISION_STYLE[activeTurn.decision].bg
                          } ${DECISION_STYLE[activeTurn.decision].text}`}
                        >
                          {DECISION_STYLE[activeTurn.decision].label}
                        </span>
                        <span className="font-mono text-[11px] text-white/50">
                          Turn #{activeTurn.turnNumber} · Policy v{activeTurn.policyVersion} ·{" "}
                          {activeTurn.totalLatencyMs.toFixed(1)}ms
                        </span>
                      </div>

                      {activeSession && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleForkReplay()}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-[11.5px] font-medium text-violet-100 hover:bg-white/12 disabled:opacity-50"
                        >
                          <GitFork className="h-3.5 w-3.5" />
                          Fork &amp; Replay
                        </button>
                      )}
                    </div>

                    {latestResult?.unprotectedComparison && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.08] px-3.5 py-2 text-[12px] text-emerald-200">
                        <Zap className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Naive unprotected stack would have closed at{" "}
                          <strong className="font-mono">
                            {formatUsd(latestResult.unprotectedComparison.pocketMarginCents)} (
                            {formatBps(latestResult.unprotectedComparison.pocketMarginBps)})
                          </strong>{" "}
                          — Hardline saved{" "}
                          <strong className="font-mono text-white">
                            {formatUsd(latestResult.unprotectedComparison.savedByFirewallCents)}
                          </strong>
                          .
                        </span>
                      </div>
                    )}

                    {/* Buyer-safe message */}
                    <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#080512] p-3.5">
                      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-violet-300">
                        Buyer-Safe Response (COGS &amp; Floor Redacted)
                      </p>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-white/90">
                        {activeTurn.buyerMessage}
                      </p>
                    </div>

                    {/* Waterfall Visualization */}
                    <div className="mt-4">
                      <WaterfallBarChart
                        requested={activeTurn.requestedWaterfall}
                        defended={
                          activeTurn.counterOffer?.waterfall ?? activeTurn.requestedWaterfall
                        }
                      />
                    </div>

                    {/* Security + Rejected Promos + Adjustments */}
                    {(activeTurn.security.findings.length > 0 ||
                      activeTurn.requestedWaterfall.rejectedPromos.length > 0 ||
                      (activeTurn.counterOffer?.adjustments.length ?? 0) > 0) && (
                      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                        {activeTurn.counterOffer &&
                          activeTurn.counterOffer.adjustments.length > 0 && (
                            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                                Solver Adjustments
                              </p>
                              <ul className="mt-2 space-y-1.5 text-[11.5px]">
                                {activeTurn.counterOffer.adjustments.map((adj, i) => (
                                  <li
                                    key={`${adj.field}-${i}`}
                                    className="flex items-center justify-between gap-2 text-white/80"
                                  >
                                    <span>
                                      {adj.fromValue} → {adj.toValue}
                                    </span>
                                    <span className="font-mono text-emerald-300">
                                      +{formatUsd(adj.recoveredCents)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                            Blocked Promos &amp; Security
                          </p>
                          <ul className="mt-2 space-y-1.5 text-[11.5px] text-white/75">
                            {activeTurn.security.findings.map((f, i) => (
                              <li key={`${f.code}-${i}`} className="flex items-center gap-1.5">
                                <ShieldAlert className="h-3 w-3 shrink-0 text-rose-300" />
                                <span className="font-mono text-[10.5px] text-rose-200">
                                  {f.code}
                                </span>
                              </li>
                            ))}
                            {activeTurn.requestedWaterfall.rejectedPromos.map((r, i) => (
                              <li key={`${r.code}-${i}`}>
                                <span className="font-mono text-rose-200">{r.code}</span>:{" "}
                                {r.reason}
                              </li>
                            ))}
                            {activeTurn.security.findings.length === 0 &&
                              activeTurn.requestedWaterfall.rejectedPromos.length === 0 && (
                                <li className="text-emerald-300">Clean — zero blocks triggered.</li>
                              )}
                          </ul>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Fork Replay Diff (if just executed) */}
                  {forkResult && (
                    <div className="hardline-dark-card rounded-2xl border border-violet-400/35 p-5">
                      <p className="flex items-center gap-2 text-[13px] font-semibold text-violet-200">
                        <GitFork className="h-4 w-4" />
                        Time-Travel Replay Diff (Margin Delta:{" "}
                        <span className="font-mono text-emerald-300">
                          {formatUsd(forkResult.totalMarginDeltaCents)}
                        </span>
                        )
                      </p>
                      <div className="mt-3 space-y-2 font-mono text-[11px]">
                        {forkResult.diffs.map((d) => (
                          <div
                            key={d.turnNumber}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#080512] px-3 py-2"
                          >
                            <span>Turn #{d.turnNumber}</span>
                            <span>
                              v{d.originalPolicyVersion} {d.originalDecision} → v
                              {d.replayedPolicyVersion} {d.replayedDecision}
                            </span>
                            <span
                              className={
                                d.marginDeltaCents >= 0 ? "text-emerald-300" : "text-rose-300"
                              }
                            >
                              {formatBps(d.originalPocketMarginBps)} →{" "}
                              {formatBps(d.replayedPocketMarginBps)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Multi-Agent Trace Timeline */}
                  <div className="hardline-dark-card rounded-2xl p-5">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                        <Activity className="h-4 w-4 text-violet-300" />
                        Multi-Agent Execution Trace
                      </h3>
                      <span className="font-mono text-[10.5px] text-white/45">
                        {activeTurn.engineMode} · {activeTurn.totalTokensUsed} tok
                      </span>
                    </div>
                    <div className="mt-3 space-y-2">
                      {activeTurn.trace.map((step, idx) => (
                        <div
                          key={`${step.agent}-${idx}`}
                          className="rounded-xl border border-white/[0.06] bg-[#080512] p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                            <span className="font-semibold text-violet-200">{step.agent}</span>
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
                                  step.status === "blocked"
                                    ? "bg-rose-500/20 text-rose-300"
                                    : step.status === "fallback"
                                      ? "bg-amber-500/20 text-amber-300"
                                      : "bg-emerald-500/15 text-emerald-300"
                                }`}
                              >
                                {step.status}
                              </span>
                              <span className="text-white/45">
                                {step.provider} · {step.latencyMs.toFixed(1)}ms
                              </span>
                            </div>
                          </div>
                          <p className="mt-1.5 text-[12px] text-white/75">{step.summary}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="hardline-dark-card rounded-2xl p-10 text-center text-white/60">
                  Launch a quote attack or 3-round AI duel on the left to inspect the live margin waterfall.
                </div>
              )}

              {/* Session History Switcher */}
              {sessions.length > 0 && (
                <div className="hardline-dark-card rounded-2xl p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                    Recent Sessions ({sessions.length})
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {sessions.slice(0, 6).map((s) => (
                      <button
                        key={s.sessionId}
                        type="button"
                        onClick={() => void handleSelectSession(s.sessionId)}
                        className={`cursor-pointer rounded-full border px-3 py-1 font-mono text-[10.5px] transition-colors ${
                          activeSession?.sessionId === s.sessionId
                            ? "border-violet-400 bg-violet-500/25 text-white"
                            : "border-white/10 bg-white/[0.03] text-white/65 hover:text-white"
                        }`}
                      >
                        {s.forkedFromSessionId ? "Fork: " : ""}
                        {s.skuId} ({s.turnCount}t)
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: POLICY CONTROL PLANE & REPLAY */}
        {!loadingBoot && !bootError && tab === "policy" && policyDraft && (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="hardline-dark-card rounded-2xl p-6 lg:col-span-7">
              <h2 className="text-[17px] font-semibold text-white">
                Live Policy Control Plane (v{policy?.version})
              </h2>
              <p className="mt-1 text-[13px] text-white/60">
                Changes persist immediately across every subsequent quote and Time-Travel Fork replay.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label className="flex justify-between font-mono text-[12px] text-white/80">
                    <span>Hard Floor Margin</span>
                    <span className="text-emerald-300">
                      {formatBps(policyDraft.floorMarginBps)}
                    </span>
                  </label>
                  <input
                    type="range"
                    min={500}
                    max={7000}
                    step={100}
                    value={policyDraft.floorMarginBps}
                    onChange={(e) =>
                      setPolicyDraft({ ...policyDraft, floorMarginBps: Number(e.target.value) })
                    }
                    className="hardline-slider mt-2.5 w-full"
                  />
                </div>

                <div>
                  <label className="flex justify-between font-mono text-[12px] text-white/80">
                    <span>Auto-Approve Margin</span>
                    <span className="text-violet-200">
                      {formatBps(policyDraft.autoApproveMarginBps)}
                    </span>
                  </label>
                  <input
                    type="range"
                    min={500}
                    max={7500}
                    step={100}
                    value={policyDraft.autoApproveMarginBps}
                    onChange={(e) =>
                      setPolicyDraft({
                        ...policyDraft,
                        autoApproveMarginBps: Number(e.target.value),
                      })
                    }
                    className="hardline-slider mt-2.5 w-full"
                  />
                </div>

                <div>
                  <label className="flex justify-between font-mono text-[12px] text-white/80">
                    <span>Max Stacked Promos</span>
                    <span>{policyDraft.maxStackedPromos}</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={1}
                    value={policyDraft.maxStackedPromos}
                    onChange={(e) =>
                      setPolicyDraft({ ...policyDraft, maxStackedPromos: Number(e.target.value) })
                    }
                    className="hardline-slider mt-2.5 w-full"
                  />
                </div>

                <div>
                  <label className="flex justify-between font-mono text-[12px] text-white/80">
                    <span>Max Payment Terms</span>
                    <span>Net-{policyDraft.maxPaymentTermsDays}</span>
                  </label>
                  <input
                    type="range"
                    min={30}
                    max={120}
                    step={15}
                    value={policyDraft.maxPaymentTermsDays}
                    onChange={(e) =>
                      setPolicyDraft({
                        ...policyDraft,
                        maxPaymentTermsDays: Number(e.target.value),
                      })
                    }
                    className="hardline-slider mt-2.5 w-full"
                  />
                </div>

                <div>
                  <label className="flex justify-between font-mono text-[12px] text-white/80">
                    <span>Max Partner MDF</span>
                    <span>{formatBps(policyDraft.maxMdfBps)}</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1000}
                    step={50}
                    value={policyDraft.maxMdfBps}
                    onChange={(e) =>
                      setPolicyDraft({ ...policyDraft, maxMdfBps: Number(e.target.value) })
                    }
                    className="hardline-slider mt-2.5 w-full"
                  />
                </div>

                <div>
                  <label className="flex justify-between font-mono text-[12px] text-white/80">
                    <span>Max Rebate Accrual</span>
                    <span>{formatBps(policyDraft.maxRebateBps)}</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1000}
                    step={50}
                    value={policyDraft.maxRebateBps}
                    onChange={(e) =>
                      setPolicyDraft({ ...policyDraft, maxRebateBps: Number(e.target.value) })
                    }
                    className="hardline-slider mt-2.5 w-full"
                  />
                </div>
              </div>

              <label className="mt-5 flex cursor-pointer items-center gap-2.5 text-[13px] text-white/85">
                <input
                  type="checkbox"
                  checked={policyDraft.allowFreightWaiver}
                  onChange={(e) =>
                    setPolicyDraft({ ...policyDraft, allowFreightWaiver: e.target.checked })
                  }
                  className="accent-violet-500"
                />
                Allow expedited freight waivers (capped at {policyDraft.maxFreightWaiverQty} units)
              </label>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSavePolicy()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-5 py-2 text-[13px] font-semibold text-[#0b0718] hover:bg-[#efeaff] disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Commit New Policy Version
                </button>
                <button
                  type="button"
                  disabled={busy || !activeSession}
                  onClick={() => {
                    setTab("workbench");
                    void handleForkReplay();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/20 px-5 py-2 text-[13px] font-semibold text-white hover:bg-violet-500/35 disabled:opacity-50"
                >
                  <GitFork className="h-4 w-4" />
                  Fork Active Session Under v{policy?.version}
                </button>
              </div>
            </section>

            <section className="hardline-dark-card rounded-2xl p-6 lg:col-span-5">
              <h3 className="text-[15px] font-semibold text-white">Runtime Guardrail Limits</h3>
              <dl className="mt-4 space-y-2.5 font-mono text-[12px]">
                <div className="flex justify-between rounded-lg border border-white/[0.06] bg-[#080512] px-3 py-2">
                  <dt className="text-white/55">Rate Limit Window</dt>
                  <dd className="text-violet-200">
                    {policyDraft.rateLimitMaxRequests} req / {policyDraft.rateLimitWindowMs / 1000}s
                  </dd>
                </div>
                <div className="flex justify-between rounded-lg border border-white/[0.06] bg-[#080512] px-3 py-2">
                  <dt className="text-white/55">Session Token Cap</dt>
                  <dd className="text-violet-200">
                    {policyDraft.maxTokensPerSession.toLocaleString("en-US")} tok
                  </dd>
                </div>
                <div className="flex justify-between rounded-lg border border-white/[0.06] bg-[#080512] px-3 py-2">
                  <dt className="text-white/55">Session Spend Cap</dt>
                  <dd className="text-emerald-300">
                    ${(policyDraft.maxCostMicroUsdPerSession / 1_000_000).toFixed(2)}
                  </dd>
                </div>
                <div className="flex justify-between rounded-lg border border-white/[0.06] bg-[#080512] px-3 py-2">
                  <dt className="text-white/55">Circuit Threshold</dt>
                  <dd className="text-violet-200">
                    {policyDraft.circuitBreakerFailureThreshold} failures
                  </dd>
                </div>
                <div className="flex justify-between rounded-lg border border-white/[0.06] bg-[#080512] px-3 py-2">
                  <dt className="text-white/55">Cost of Capital APR</dt>
                  <dd className="text-violet-200">
                    {formatBps(policyDraft.costOfCapitalAprBps)}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        )}

        {/* TAB 3: TAMPER-EVIDENT AUDIT CHAIN */}
        {!loadingBoot && !bootError && tab === "audit" && (
          <div className="mt-6 space-y-5">
            <div className="hardline-dark-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-violet-300">
                  SHA-256 Hash-Chained Ledger
                </p>
                <p className="mt-1 font-mono text-[13px] text-white">
                  Head: {auditVerification?.headHash ?? "genesis"}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`rounded-full border px-3 py-1 font-mono text-[11px] font-semibold ${
                    auditVerification?.valid
                      ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                      : "border-rose-400/35 bg-rose-500/15 text-rose-300"
                  }`}
                >
                  {auditVerification?.valid
                    ? `INTACT · ${auditVerification.totalEntries} ENTRIES`
                    : `BROKEN @ #${auditVerification?.brokenAtSeq}`}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleVerifyAudit()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-[12.5px] font-semibold text-[#0b0718] hover:bg-[#efeaff]"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verify Integrity
                </button>
              </div>
            </div>

            <div className="hardline-dark-card overflow-x-auto rounded-2xl p-4">
              <table className="w-full min-w-[700px] text-left font-mono text-[11.5px]">
                <thead className="border-b border-white/[0.08] text-white/45">
                  <tr>
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Event</th>
                    <th className="py-2 pr-3">Policy</th>
                    <th className="py-2 pr-3">Summary</th>
                    <th className="py-2">Hash (prev → curr)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-white/80">
                  {[...auditEntries].reverse().map((e) => (
                    <tr key={e.seq}>
                      <td className="py-2.5 pr-3 text-violet-300">{e.seq}</td>
                      <td className="py-2.5 pr-3">{e.eventType}</td>
                      <td className="py-2.5 pr-3">v{e.policyVersion}</td>
                      <td className="py-2.5 pr-3 font-sans text-[12px]">{e.summary}</td>
                      <td className="py-2.5 text-[10.5px] text-white/50">
                        {e.prevHash.slice(0, 8)} → {e.entryHash.slice(0, 12)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}