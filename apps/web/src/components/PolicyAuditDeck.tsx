"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  GitFork,
  Hash,
  ShieldAlert,
} from "lucide-react";

interface ArchCard {
  id: string;
  title: string;
  summary: string;
  badge: string;
  href: string;
  cta: string;
  icon: "fork" | "hash" | "circuit" | "shield";
  rows: Array<{ label: string; value: string; accent: "emerald" | "violet" | "rose" }>;
}

const ARCH_CARDS: ArchCard[] = [
  {
    id: "replay",
    title: "Time-Travel Policy Fork & Replay",
    summary:
      "Tighten your margin floor or disable freight waivers live, fork any past negotiation at turn N, and watch historical approvals flip to counter-offers with exact dollar deltas.",
    badge: "Orchestration",
    href: "/control-room?tab=policy",
    cta: "Try Policy Fork",
    icon: "fork",
    rows: [
      { label: "Policy v1 → v2", value: "Floor 68.0%", accent: "violet" },
      { label: "Decision Flip", value: "BLOCK_AND_COUNTER", accent: "rose" },
      { label: "Replay Latency", value: "0.4ms exact", accent: "emerald" },
    ],
  },
  {
    id: "audit",
    title: "SHA-256 Hash-Chained Audit Ledger",
    summary:
      "Every policy mutation, KYA revocation, fault injection, and counter-offer appends to a tamper-evident SHA-256 chain. Mutating a single character invalidates downstream hashes instantly.",
    badge: "Auditability",
    href: "/control-room?tab=audit",
    cta: "Verify Chain",
    icon: "hash",
    rows: [
      { label: "Chain Status", value: "VALID", accent: "emerald" },
      { label: "Hash Algorithm", value: "SHA-256 canonical", accent: "violet" },
      { label: "Tamper Detection", value: "Exact seq # pin", accent: "violet" },
    ],
  },
  {
    id: "circuit",
    title: "Circuit Breaker & Zero-Token Fallback",
    summary:
      "Simulated HTTP 429 storms, timeouts, and malformed JSON trigger exponential backoff, trip the breaker open, and seamlessly fall back to deterministic quoting with zero downtime.",
    badge: "Resilience",
    href: "/control-room?scenario=llm_outage_resilience",
    cta: "Inject 429 Fault",
    icon: "circuit",
    rows: [
      { label: "Breaker Threshold", value: "3 consecutive", accent: "violet" },
      { label: "Fallback Mode", value: "deterministic", accent: "emerald" },
      { label: "Idempotency Cache", value: "15 min TTL", accent: "violet" },
    ],
  },
  {
    id: "redaction",
    title: "Outgoing COGS Redaction Firewall",
    summary:
      "A deterministic Risk Verifier scans every buyer-facing response after LLM generation, ensuring unit costs, total COGS, and exact floor percentages can never leak externally.",
    badge: "Security",
    href: "/control-room?scenario=injection_ceo_spoof",
    cta: "Run Spoof Test",
    icon: "shield",
    rows: [
      { label: "COGS Projection", value: "STRIPPED", accent: "emerald" },
      { label: "Zero-Width Clean", value: "NFKC normalized", accent: "violet" },
      { label: "Override Phrases", value: "QUARANTINED", accent: "rose" },
    ],
  },
];

export function PolicyAuditDeck() {
  const [offset, setOffset] = useState(0);
  const visible = [
    ARCH_CARDS[offset % ARCH_CARDS.length],
    ARCH_CARDS[(offset + 1) % ARCH_CARDS.length],
  ];

  const renderIcon = (icon: ArchCard["icon"]) => {
    switch (icon) {
      case "fork":
        return <GitFork className="h-4 w-4 text-violet-300" />;
      case "hash":
        return <Hash className="h-4 w-4 text-emerald-300" />;
      case "circuit":
        return <Activity className="h-4 w-4 text-violet-300" />;
      default:
        return <ShieldAlert className="h-4 w-4 text-rose-300" />;
    }
  };

  return (
    <section id="architecture" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <div className="mx-auto max-w-2xl text-center">
        <span className="hardline-pill-dark inline-flex items-center rounded-full px-3.5 py-1 text-[11.5px] font-medium">
          Architecture
        </span>
        <h2 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-[42px] sm:leading-[1.12]">
          Engineering built for adversarial autonomy
        </h2>
        <p className="mt-3 text-[14.5px] leading-relaxed text-white/60">
          Zero runtime dependencies inside the core proxy—every agent boundary is guarded by typed schemas, integer math, and verifiable replay logs.
        </p>
      </div>

      <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {visible.map((card) => (
          <article
            key={card.id}
            className="hardline-dark-card group grid grid-cols-1 overflow-hidden rounded-3xl p-5 sm:grid-cols-12 sm:gap-5 sm:p-6"
          >
            {/* Left mini visual panel */}
            <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#080512] p-4 sm:col-span-5">
              <div className="flex items-center justify-between">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]">
                  {renderIcon(card.icon)}
                </span>
                <span className="rounded-full border border-violet-400/25 bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-medium text-violet-200">
                  {card.badge}
                </span>
              </div>

              <div className="mt-5 space-y-2">
                {card.rows.map((r) => (
                  <div
                    key={r.label}
                    className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-1.5 font-mono text-[10.5px]"
                  >
                    <span className="text-white/50">{r.label}</span>
                    <span
                      className={
                        r.accent === "emerald"
                          ? "font-semibold text-emerald-300"
                          : r.accent === "rose"
                            ? "font-semibold text-rose-300"
                            : "font-semibold text-violet-200"
                      }
                    >
                      {r.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right copy + white pill button */}
            <div className="mt-5 flex flex-col justify-between sm:col-span-7 sm:mt-0">
              <div>
                <h3 className="text-[19px] font-semibold tracking-tight text-white">
                  {card.title}
                </h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-white/62">
                  {card.summary}
                </p>
              </div>
              <div className="mt-5">
                <Link
                  href={card.href}
                  className="inline-flex items-center rounded-full bg-white px-4 py-1.5 text-[12.5px] font-semibold text-[#0b0718] transition-transform hover:scale-[1.02] hover:bg-[#efeaff]"
                >
                  {card.cta}
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* Carousel arrows matching reference */}
      <div className="mt-7 flex items-center justify-center gap-3">
        <button
          type="button"
          aria-label="Previous architecture highlights"
          onClick={() => setOffset((prev) => (prev - 1 + ARCH_CARDS.length) % ARCH_CARDS.length)}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white/75 transition-colors hover:bg-white/12 hover:text-white"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Next architecture highlights"
          onClick={() => setOffset((prev) => (prev + 1) % ARCH_CARDS.length)}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white/75 transition-colors hover:bg-white/12 hover:text-white"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}