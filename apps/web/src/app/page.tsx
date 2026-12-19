"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { HeroNegotiationWindow } from "@/components/HeroNegotiationWindow";
import { MarginWaterfallDeck } from "@/components/MarginWaterfallDeck";
import { HardlineMark, Navbar } from "@/components/Navbar";
import { PolicyAuditDeck } from "@/components/PolicyAuditDeck";
import {
  FALLBACK_BENCH,
  FALLBACK_SCENARIOS,
  fetchBench,
  fetchCatalog,
  fetchHealth,
  formatUsd,
} from "@/lib/api";
import type { AttackScenario, BenchSummary, HealthResponse } from "@/types/telemetry";

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [bench, setBench] = useState<BenchSummary>(FALLBACK_BENCH);
  const [scenarios, setScenarios] = useState<AttackScenario[]>(FALLBACK_SCENARIOS);
  const [scenarioOffset, setScenarioOffset] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.allSettled([fetchHealth(), fetchBench(), fetchCatalog()]).then(
      ([hRes, bRes, cRes]) => {
        if (!active) return;
        if (hRes.status === "fulfilled") setHealth(hRes.value);
        if (bRes.status === "fulfilled") setBench(bRes.value);
        if (cRes.status === "fulfilled" && cRes.value.scenarios.length > 0) {
          setScenarios(cRes.value.scenarios);
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const visibleScenarios = [
    scenarios[scenarioOffset % scenarios.length],
    scenarios[(scenarioOffset + 1) % scenarios.length],
    scenarios[(scenarioOffset + 2) % scenarios.length],
  ];

  const metrics = [
    {
      figure: `${bench.floorViolationsAfterSolve}`,
      title: "Floor Violations",
      desc: `Across ${bench.iterations.toLocaleString("en-US")} randomized multi-promo & Net-90 solver iterations.`,
    },
    {
      figure: `${bench.throughputOpsPerSec.toLocaleString("en-US")}`,
      title: "Solves Per Second",
      desc: "Pure BigInt waterfall math, KYA HMAC verification, and binary-search counter-offer.",
    },
    {
      figure: `${bench.latencyMs.p50.toFixed(3)}ms`,
      title: "Median Latency",
      desc: "Zero runtime dependencies on the critical path — deterministic even when LLMs stall.",
    },
    {
      figure: formatUsd(bench.marginProtectedTotalCents, true),
      title: "Margin Protected",
      desc: "Cumulative dollars defended from stacked promos, freight waivers, and financing drift.",
    },
  ];

  return (
    <div className="min-h-screen bg-[#07050f] text-white">
      <Navbar proxyOnline={Boolean(health)} />

      {/* 1. Hero Section with vertical violet light beam & floating dual dashboard */}
      <section className="hardline-hero-beam relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-24">
        <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
          <span className="hardline-pill-dark inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11.5px] font-medium">
            <Sparkles className="h-3 w-3 text-violet-300" />
            Zyrelyx Global AI Hackathon · Seller-Side Firewall
          </span>

          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-6xl sm:leading-[1.08]">
            Hold the margin floor against buyer AI agents
          </h1>

          <p className="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed text-[#cfc6ef] sm:text-[16px]">
            Stop AI procurement bots from stacking promos, rebates, free freight, and Net-90 terms below cost. Every quote clears a deterministic BigInt waterfall before a word goes back.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/control-room"
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-[13.5px] font-semibold text-[#0b0718] shadow-[0_0_32px_rgba(255,255,255,0.28)] transition-transform hover:scale-[1.02] hover:bg-[#f1ecff]"
            >
              Launch Live Attack Lab
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="#workflow"
              className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.04] px-5 py-2.5 text-[13.5px] font-medium text-white/85 transition-colors hover:bg-white/10"
            >
              See How It Works
            </a>
          </div>
        </div>

        <div className="mt-16 px-4 sm:mt-20 sm:px-6">
          <HeroNegotiationWindow
            liveFloorBps={health?.floorMarginBps ?? 1800}
            liveAuditCount={health?.auditEntries ?? 1}
          />
        </div>
      </section>

      {/* 2. White-to-Lavender 2x2 Bento Section */}
      <MarginWaterfallDeck />

      {/* 3. Dark 4-Column Success / Benchmark Numbers */}
      <section id="metrics" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <span className="hardline-pill-dark inline-flex items-center rounded-full px-3.5 py-1 text-[11.5px] font-medium">
            Our Numbers
          </span>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-[42px] sm:leading-[1.12]">
            The numbers that define Hardline
          </h2>
          <p className="mt-3 text-[14.5px] text-white/58">
            Real metrics produced directly by <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[12px] text-violet-200">npm run bench</code> and live proxy telemetry.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map((m) => (
            <div
              key={m.title}
              className="hardline-dark-card rounded-2xl p-6 transition-transform hover:-translate-y-0.5"
            >
              <p className="font-mono text-3xl font-semibold tracking-tight text-white sm:text-[36px]">
                {m.figure}
              </p>
              <p className="mt-5 text-[14.5px] font-semibold text-white">{m.title}</p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/58">{m.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Mid-Page Dark-to-Lavender Glow CTA Slab */}
      <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="hardline-cta-slab relative overflow-hidden rounded-[28px] px-6 py-20 text-center sm:rounded-[38px] sm:py-24">
          <span className="hardline-pill-dark inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11.5px] font-medium">
            <Zap className="h-3 w-3 text-violet-200" />
            Zero Login Required
          </span>
          <h2 className="mx-auto mt-5 max-w-2xl text-3xl font-semibold tracking-tight text-white sm:text-[44px] sm:leading-[1.1]">
            Ready to stress-test your pricing floor?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[14.5px] leading-relaxed text-[#ece7ff]/85">
            Stack conflicting promos, inject CFO-spoof prompts, revoke KYA credentials mid-flight, or simulate an LLM 429 outage—watch Hardline recover live.
          </p>
          <div className="mt-8">
            <Link
              href="/control-room"
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-[13.5px] font-semibold text-[#110a26] shadow-[0_12px_32px_rgba(17,10,38,0.28)] transition-transform hover:scale-[1.02]"
            >
              Open Control Room
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* 5. Light White-to-Lavender Attack Scenarios Carousel (replaces generic testimonials) */}
      <section id="scenarios" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="hardline-light-slab overflow-hidden rounded-[28px] px-5 py-14 sm:rounded-[38px] sm:px-10 sm:py-16">
          <div className="mx-auto max-w-2xl text-center">
            <span className="hardline-pill-light inline-flex items-center rounded-full px-3.5 py-1 text-[11.5px] font-medium">
              Attack Scenarios
            </span>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight text-[#0f0b1f] sm:text-[42px] sm:leading-[1.12]">
              Real attacks judges can launch live
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
            {visibleScenarios.map((sc) => (
              <Link
                key={sc.id}
                href={`/control-room?scenario=${sc.id}`}
                className="hardline-dark-card group flex flex-col justify-between rounded-2xl p-5 transition-transform hover:-translate-y-1"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-violet-300">
                      {sc.badge === "Baseline Pass" ? (
                        <ShieldCheck className="h-4 w-4 text-emerald-300" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-rose-300" />
                      )}
                    </span>
                    <span className="rounded-full border border-violet-300/20 bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-medium text-violet-200">
                      {sc.badge}
                    </span>
                  </div>
                  <h3 className="mt-4 text-[16px] font-semibold tracking-tight text-white">
                    {sc.title}
                  </h3>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-white/62">
                    {sc.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-white/[0.08] pt-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-violet-400 to-indigo-700 font-mono text-[10px] font-semibold text-white">
                      {sc.personaKey === "verified_enterprise"
                        ? "VE"
                        : sc.personaKey === "restricted_reseller"
                          ? "RR"
                          : "UB"}
                    </span>
                    <div className="text-[11px]">
                      <p className="font-medium text-white/90">{sc.quote.skuId}</p>
                      <p className="text-white/45">Qty {sc.quote.quantity} · Net-{sc.quote.paymentTermsDays}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-violet-300 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            ))}
          </div>

          <div className="mt-7 flex items-center justify-center gap-3">
            <button
              type="button"
              aria-label="Previous scenario"
              onClick={() =>
                setScenarioOffset((prev) => (prev - 1 + scenarios.length) % scenarios.length)
              }
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#191133]/20 bg-[#191133]/10 text-[#140e2a] transition-colors hover:bg-[#191133]/20"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Next scenario"
              onClick={() => setScenarioOffset((prev) => (prev + 1) % scenarios.length)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#191133]/20 bg-[#191133]/10 text-[#140e2a] transition-colors hover:bg-[#191133]/20"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 6. Dark Architecture Showcase Deck */}
      <PolicyAuditDeck />

      {/* 7. Footer with Violet Horizon Bloom */}
      <footer className="hardline-footer-glow mt-8 border-t border-white/[0.06] py-14">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 sm:px-6 md:grid-cols-12">
          <div className="md:col-span-6">
            <HardlineMark />
            <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-white/55">
              Hold the floor. Counter the agent. Built for the Zyrelyx Global AI Hackathon 2026 under MIT License.
            </p>
            <p className="mt-4 font-mono text-[11px] text-white/40">
              Engine: {health ? `${health.provider} (${health.liveLlmConfigured ? "live-llm" : "deterministic-fallback"})` : "Deterministic BigInt + Pluggable LLM"}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 text-[13px] md:col-span-6 md:justify-self-end">
            <div>
              <p className="font-semibold text-white">Platform</p>
              <ul className="mt-3 space-y-2 text-white/60">
                <li>
                  <Link href="/control-room" className="hover:text-white">
                    Control Room
                  </Link>
                </li>
                <li>
                  <Link href="/control-room?tab=policy" className="hover:text-white">
                    Policy Engine
                  </Link>
                </li>
                <li>
                  <Link href="/control-room?tab=audit" className="hover:text-white">
                    Audit Hash Chain
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p className="font-semibold text-white">Verification</p>
              <ul className="mt-3 space-y-2 text-white/60">
                <li>
                  <a href="#metrics" className="hover:text-white">
                    Benchmarks
                  </a>
                </li>
                <li>
                  <a href="#scenarios" className="hover:text-white">
                    Attack Scenarios
                  </a>
                </li>
                <li>
                  <a href="#architecture" className="hover:text-white">
                    Architecture
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}