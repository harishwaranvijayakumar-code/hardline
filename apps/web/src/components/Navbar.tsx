"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck } from "lucide-react";

export function HardlineMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-gradient-to-br from-[#2a1d54] to-[#0f0b1f] shadow-[0_0_24px_rgba(124,77,255,0.45)]">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" aria-hidden="true">
          <path
            d="M5.5 5.5v13M18.5 5.5v13M5.5 12h13"
            stroke="#c4b5fd"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M3.5 16.5h17"
            stroke="#ffffff"
            strokeOpacity="0.85"
            strokeWidth="1.2"
            strokeDasharray="2 2"
          />
        </svg>
      </span>
      {!compact && (
        <span className="text-[15px] font-semibold tracking-tight text-white">
          Hardline
        </span>
      )}
    </span>
  );
}

export function Navbar({ proxyOnline }: { proxyOnline?: boolean }) {
  const pathname = usePathname();
  const inControlRoom = pathname === "/control-room";

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#07050f]/75 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="transition-opacity hover:opacity-90">
          <HardlineMark />
        </Link>

        <nav className="hidden items-center gap-7 text-[13px] font-medium text-white/70 md:flex">
          <Link href="/#workflow" className="transition-colors hover:text-white">
            Workflow
          </Link>
          <Link href="/#metrics" className="transition-colors hover:text-white">
            Benchmarks
          </Link>
          <Link href="/#scenarios" className="transition-colors hover:text-white">
            Scenarios
          </Link>
          <Link href="/#architecture" className="transition-colors hover:text-white">
            Architecture
          </Link>
          {typeof proxyOnline === "boolean" && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/75"
              title={proxyOnline ? "Connected to live Hardline proxy" : "Proxy warming up — showing verified snapshot"}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  proxyOnline ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-amber-400"
                }`}
              />
              {proxyOnline ? "Live Proxy" : "Snapshot Mode"}
            </span>
          )}
        </nav>

        <div className="flex items-center gap-2.5">
          {inControlRoom ? (
            <Link
              href="/"
              className="rounded-full border border-white/15 bg-white/[0.05] px-4 py-1.5 text-[13px] font-medium text-white/90 transition-colors hover:bg-white/10"
            >
              Overview
            </Link>
          ) : (
            <Link
              href="/control-room"
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-[13px] font-semibold text-[#0b0718] shadow-[0_0_24px_rgba(255,255,255,0.22)] transition-transform hover:scale-[1.02] hover:bg-[#f1edff]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#5b21b6]" />
              Control Room
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}