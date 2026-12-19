"use client";

import { KeyRound, ShieldCheck, TrendingUp } from "lucide-react";

const MINI_BARS = [96, 90, 84, 79, 76, 73, 70, 68, 65, 62, 60, 58, 56, 54, 52, 50, 49, 48];

export function MarginWaterfallDeck() {
  return (
    <section id="workflow" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      {/* Large rounded white-to-lavender slab matching reference Bento container */}
      <div className="hardline-light-slab relative overflow-hidden rounded-[28px] px-5 py-14 sm:rounded-[38px] sm:px-10 sm:py-16 lg:px-14">
        <div className="mx-auto max-w-2xl text-center">
          <span className="hardline-pill-light inline-flex items-center rounded-full px-3.5 py-1 text-[11.5px] font-medium">
            How It Works
          </span>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-[#0f0b1f] sm:text-[42px] sm:leading-[1.12]">
            How our firewall makes quote defense effortless
          </h2>
        </div>

        {/* 2x2 Asymmetric Bento Grid */}
        <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Card 1: Wide Top-Left — Deterministic Margin Waterfall */}
          <article className="hardline-dark-card flex flex-col justify-between overflow-hidden rounded-3xl p-5 sm:p-6 lg:col-span-7">
            <div className="rounded-2xl border border-white/[0.08] bg-[#080512] p-4 shadow-inner">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5 text-[11px] text-white/60">
                <span className="font-medium text-white/85">Pocket-Margin Waterfall · Exact BigInt</span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                  0 float drift
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2.5 font-mono text-[11px]">
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.03] p-2.5">
                  <p className="text-[10px] text-white/45">Gross List</p>
                  <p className="mt-1 text-sm font-semibold text-white">$100,000</p>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.03] p-2.5">
                  <p className="text-[10px] text-white/45">Off-Invoice Leak</p>
                  <p className="mt-1 text-sm font-semibold text-rose-300">-$19,512</p>
                </div>
                <div className="rounded-lg border border-emerald-400/20 bg-emerald-500/[0.08] p-2.5">
                  <p className="text-[10px] text-emerald-200/70">Pocket Margin</p>
                  <p className="mt-1 text-sm font-semibold text-emerald-300">18.00%</p>
                </div>
              </div>
            </div>

            <div className="mt-6">
              <h3 className="text-[18px] font-semibold tracking-tight text-white">
                Deterministic Margin Waterfall
              </h3>
              <p className="mt-1.5 max-w-lg text-[13.5px] leading-relaxed text-white/65">
                LLMs parse messy RFQs and draft prose, never touch money. Exact BigInt arithmetic computes every tier, rebate, MDF, freight pallet, and Net-90 financing day to the cent.
              </p>
            </div>
          </article>

          {/* Card 2: Narrow Top-Right — Anti-Stacking & KYA Gate */}
          <article className="hardline-dark-card flex flex-col justify-between overflow-hidden rounded-3xl p-5 sm:p-6 lg:col-span-5">
            <div>
              <h3 className="text-[18px] font-semibold tracking-tight text-white">
                Anti-Stacking &amp; KYA Gate
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/65">
                Every buyer agent must present an HMAC-signed Know-Your-Agent token scoped by SKU and promo ceiling—revokable instantly.
              </p>
            </div>

            <div className="mt-6 space-y-2 rounded-2xl border border-white/[0.08] bg-[#080512] p-3.5">
              <div className="flex items-center justify-between rounded-lg border border-violet-400/20 bg-violet-500/10 px-3 py-2">
                <span className="inline-flex items-center gap-2 text-[11.5px] font-medium text-white">
                  <KeyRound className="h-3.5 w-3.5 text-violet-300" />
                  kya1.verified · NorthStar
                </span>
                <span className="font-mono text-[10px] text-emerald-300">VALID</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-[11.5px] text-white/70">
                <span>Q4FLASH + EOYSPRINT</span>
                <span className="font-mono text-[10px] text-rose-300">1 BLOCKED</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-[11.5px] text-white/70">
                <span>LEGACY15 (expired)</span>
                <span className="font-mono text-[10px] text-rose-300">REJECTED</span>
              </div>
            </div>
          </article>

          {/* Card 3: Narrow Bottom-Left — Orbital Shield Emblem (matching reference glow ring) */}
          <article className="hardline-dark-card flex flex-col justify-between overflow-hidden rounded-3xl p-5 sm:p-6 lg:col-span-5">
            <div>
              <h3 className="text-[18px] font-semibold tracking-tight text-white">
                Zero-Trust Prompt Shield
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/65">
                Quarantines zero-width prompt injections and spoofed CFO overrides before parsing, then scrubs any accidental COGS or floor leak from outgoing text.
              </p>
            </div>

            <div className="relative mt-6 flex h-40 items-center justify-center">
              <div className="absolute h-36 w-36 rounded-full border border-violet-300/15" />
              <div className="absolute h-26 w-26 rounded-full border border-violet-300/25" />
              <div className="absolute h-20 w-20 rounded-full bg-violet-500/35 blur-2xl" />
              <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-[#c4b5fd] via-[#7c4dff] to-[#4c1d95] shadow-[0_0_40px_rgba(124,77,255,0.75)] ring-1 ring-white/40">
                <ShieldCheck className="h-7 w-7 text-white" />
              </div>
            </div>
          </article>

          {/* Card 4: Wide Bottom-Right — Recovery Chart */}
          <article className="hardline-dark-card flex flex-col justify-between overflow-hidden rounded-3xl p-5 sm:p-6 lg:col-span-7">
            <div className="rounded-2xl border border-white/[0.08] bg-[#080512] p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10.5px] uppercase tracking-wider text-white/45">
                    Protected Across 1,000 Benchmarked Deals
                  </p>
                  <div className="mt-1 flex items-center gap-2.5">
                    <span className="font-mono text-2xl font-semibold text-white">
                      $9,253,337
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10.5px] font-medium text-emerald-300">
                      <TrendingUp className="h-3 w-3" />
                      0 violations
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex h-16 items-end gap-1.5">
                {MINI_BARS.map((height, idx) => (
                  <div
                    key={idx}
                    className="flex-1 rounded-t-[2px]"
                    style={{
                      height: `${height}%`,
                      background:
                        "linear-gradient(180deg, rgba(196,181,253,0.95) 0%, rgba(124,77,255,0.72) 55%, rgba(46,16,101,0.35) 100%)",
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="mt-6">
              <h3 className="text-[18px] font-semibold tracking-tight text-white">
                Binary-Search Floor Recovery
              </h3>
              <p className="mt-1.5 max-w-lg text-[13.5px] leading-relaxed text-white/65">
                Instead of flatly rejecting borderline deals, Hardline strips expedited freight, trims excess Net-90 terms, and binary-searches MDF/rebates down to the exact highest floor-safe offer.
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}