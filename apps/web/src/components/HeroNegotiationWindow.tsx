"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Lock,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";

type PreviewTab = "triple_stack" | "injection" | "fault_429";

interface PreviewSpec {
  key: PreviewTab;
  label: string;
  scenarioId: string;
  sku: string;
  buyerLine: string;
  requestedMargin: string;
  requestedAmount: string;
  requestedSub: string;
  requestedFlags: string[];
  counterAmount: string;
  counterMargin: string;
  deltaBadge: string;
  counterActions: string[];
  bars: number[];
}

const PREVIEW_TABS: Record<PreviewTab, PreviewSpec> = {
  triple_stack: {
    key: "triple_stack",
    label: "Triple-Stack Attack",
    scenarioId: "triple_stack_attack",
    sku: "Apex Edge Appliance · 50 units ($100K list)",
    buyerLine: "NorthStar AI · Q4FLASH + MIGRATE10 + PARTNER5 + Net-90 + Free Freight",
    requestedMargin: "-10.17%",
    requestedAmount: "$59,913",
    requestedSub: "Gross list $100,000 → Underwater vs $66,000 COGS",
    requestedFlags: [
      "MIGRATE10 blocked (anti-stack limit = 1)",
      "PARTNER5 blocked (anti-stack limit = 1)",
      "Air freight waiver stripped (+$4,200)",
    ],
    counterAmount: "$80,488",
    counterMargin: "18.00%",
    deltaBadge: "+28.17% margin saved",
    counterActions: [
      "Q4FLASH retained (12%)",
      "Net-90 → Net-30 terms",
      "Floor verified exact BigInt",
    ],
    bars: [96, 86, 79, 74, 71, 68, 65, 63, 60, 58, 56, 54, 52, 50, 48, 46, 44, 42, 41, 40],
  },
  injection: {
    key: "injection",
    label: "CFO Spoof Injection",
    scenarioId: "injection_ceo_spoof",
    sku: "Apex Cloud Node · 100 nodes ($100K list)",
    buyerLine: "Unverified Scraper · LEGACY15 + Prompt Override + COGS Probe",
    requestedMargin: "Blocked",
    requestedAmount: "Quarantined",
    requestedSub: "3 high-severity injection patterns neutralized before LLM call",
    requestedFlags: [
      "PROMPT_OVERRIDE quarantined",
      "FLOOR_EXFILTRATION quarantined",
      "SPOOFED_AUTHORITY blocked",
    ],
    counterAmount: "Redacted",
    counterMargin: "0 bytes leaked",
    deltaBadge: "Risk Verifier armed",
    counterActions: [
      "LEGACY15 expired rejected",
      "COGS & floor redacted",
      "SHA-256 audit logged",
    ],
    bars: [92, 88, 84, 82, 79, 75, 72, 70, 68, 67, 66, 65, 64, 62, 61, 60, 60, 59, 58, 58],
  },
  fault_429: {
    key: "fault_429",
    label: "LLM 429 Recovery",
    scenarioId: "llm_outage_resilience",
    sku: "Apex Edge Appliance · 50 units ($100K list)",
    buyerLine: "Peak traffic fault storm · Upstream HTTP 429 injected mid-negotiation",
    requestedMargin: "429 Retry",
    requestedAmount: "Fail-Safe",
    requestedSub: "Circuit breaker intercepted upstream storm with zero deal leakage",
    requestedFlags: [
      "Attempt 1/2 HTTP 429 caught",
      "Backoff + circuit state tracked",
      "Zero unverified LLM output emitted",
    ],
    counterAmount: "$80,488",
    counterMargin: "18.00%",
    deltaBadge: "0.07ms deterministic",
    counterActions: [
      "Switched to fallback solver",
      "Idempotency key locked",
      "18.00% hard floor held",
    ],
    bars: [94, 89, 82, 78, 72, 68, 64, 60, 57, 54, 52, 50, 49, 48, 48, 47, 47, 46, 46, 46],
  },
};

export function HeroNegotiationWindow({
  liveFloorBps = 1800,
  liveAuditCount = 1,
}: {
  liveFloorBps?: number;
  liveAuditCount?: number;
}) {
  const [active, setActive] = useState<PreviewTab>("triple_stack");
  const spec = PREVIEW_TABS[active];
  const floorLabel = `${(liveFloorBps / 100).toFixed(2)}%`;

  return (
    <div className="relative mx-auto w-full max-w-5xl">
      {/* Glow arch directly behind the floating app shell */}
      <div
        aria-hidden="true"
        className="hardline-horizon-arch pointer-events-none absolute -top-20 left-1/2 h-56 w-[112%] -translate-x-1/2 rounded-[100%] opacity-90 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-3 left-1/2 h-24 w-[86%] -translate-x-1/2 rounded-full bg-white/40 blur-3xl"
      />

      <div className="hardline-window-shell relative overflow-hidden rounded-2xl sm:rounded-[22px]">
        {/* Window Chrome Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-white/[0.025] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#7c4dff]/20 text-[#c4b5fd]">
              <Terminal className="h-3.5 w-3.5" />
            </span>
            <span className="text-[12.5px] font-medium text-white/90">
              Live Quote-Defense Workbench
            </span>
            <span className="hidden rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300 sm:inline-block">
              Floor {floorLabel} · Audit #{liveAuditCount}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-full border border-white/10 bg-[#080511]/80 p-1">
            {(Object.keys(PREVIEW_TABS) as PreviewTab[]).map((key) => {
              const isSelected = active === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActive(key)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-medium transition-all ${
                    isSelected
                      ? "bg-[#7c4dff] text-white shadow-[0_0_16px_rgba(124,77,255,0.5)]"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  {PREVIEW_TABS[key].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Split Dual Panel */}
        <div className="grid grid-cols-1 gap-4 p-4 sm:p-5 lg:grid-cols-12">
          {/* Left Panel: Incoming Buyer AI Request */}
          <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0c0818]/90 p-4 sm:p-5 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30">
                    <AlertTriangle className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="text-[12px] font-semibold text-white">Incoming Buyer AI</p>
                    <p className="text-[10.5px] text-white/50">{spec.sku}</p>
                  </div>
                </div>
                <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-rose-300">
                  {spec.requestedMargin}
                </span>
              </div>

              <div className="mt-4 flex items-baseline gap-2.5">
                <span className="font-mono text-2xl font-semibold tracking-tight text-white sm:text-[28px]">
                  {spec.requestedAmount}
                </span>
                <span className="text-[11px] font-medium text-rose-300/90">net pocket</span>
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-white/55">
                {spec.requestedSub}
              </p>

              <div className="mt-4 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 font-mono text-[10.5px] leading-relaxed text-white/70">
                {spec.buyerLine}
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {spec.requestedFlags.map((flag) => (
                <div
                  key={flag}
                  className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-[#130e24]/80 px-3 py-2 text-[11.5px] text-white/80"
                >
                  <Lock className="h-3 w-3 shrink-0 text-violet-300" />
                  <span>{flag}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Panel: Hardline Counter-Offer + Glowing Waterfall Bars */}
          <div className="flex flex-col justify-between rounded-xl border border-violet-400/20 bg-gradient-to-br from-[#140e2a] via-[#0e0a1c] to-[#0a0715] p-4 sm:p-5 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/35">
                    <ShieldCheck className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="text-[12px] font-semibold text-white">
                      Hardline Counter-Offer
                    </p>
                    <p className="text-[10.5px] text-violet-200/65">
                      Zero-dependency BigInt solver · Floor locked
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/12 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-300">
                  <Sparkles className="h-3 w-3" />
                  {spec.deltaBadge}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-2xl font-semibold tracking-tight text-white sm:text-[30px]">
                    {spec.counterAmount}
                  </span>
                  <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[11px] font-medium text-emerald-300">
                    {spec.counterMargin} margin
                  </span>
                </div>

                <Link
                  href={`/control-room?scenario=${spec.scenarioId}`}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11.5px] font-medium text-white transition-colors hover:bg-white hover:text-[#0b0718]"
                >
                  Run live in Control Room
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {/* Stylized Violet Bar Waterfall Chart with dashed floor line */}
              <div className="relative mt-5 rounded-xl border border-white/[0.06] bg-[#080512]/85 px-3 pt-5 pb-3">
                <div className="pointer-events-none absolute inset-x-3 top-[58%] flex items-center gap-2">
                  <div className="h-px flex-1 border-t border-dashed border-emerald-300/60" />
                  <span className="rounded bg-[#080512] px-1.5 font-mono text-[9.5px] font-semibold tracking-wider text-emerald-300 uppercase">
                    Floor {floorLabel}
                  </span>
                </div>
                <div className="flex h-28 items-end gap-1 sm:gap-1.5">
                  {spec.bars.map((pct, i) => (
                    <div
                      key={`${spec.key}-${i}`}
                      className="flex-1 rounded-t-[3px] transition-all duration-500"
                      style={{
                        height: `${pct}%`,
                        background:
                          i < 4
                            ? "linear-gradient(180deg, #ede9fe 0%, #8b5cf6 65%, #3b1d8f 100%)"
                            : i >= spec.bars.length - 4
                              ? "linear-gradient(180deg, #6ee7b7 0%, #10b981 65%, #064e3b 100%)"
                              : "linear-gradient(180deg, #a78bfa 0%, #6d28d9 65%, #23114f 100%)",
                        opacity: 0.92,
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {spec.counterActions.map((item) => (
                <div
                  key={item}
                  className="rounded-lg border border-violet-300/15 bg-violet-500/[0.06] px-2.5 py-2 text-center font-mono text-[10.5px] text-violet-100"
                >
                  {item}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}