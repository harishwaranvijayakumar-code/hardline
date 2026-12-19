import type { Metadata } from "next";
import "./globals.css";

const FAVICON_SVG = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#6d28d9"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="#0d0919"/><path d="M9 8v16M23 8v16M9 16h14" stroke="url(#g)" stroke-width="3.2" stroke-linecap="round"/><path d="M6 21.5h20" stroke="#ffffff" stroke-opacity="0.7" stroke-width="1.3" stroke-dasharray="2.5 2.5"/></svg>`,
);

export const metadata: Metadata = {
  title: "Hardline — Hold the floor. Counter the agent.",
  description:
    "Seller-side deterministic pocket-margin waterfall and multi-agent quote-defense firewall against aggressive buyer AI agents.",
  icons: {
    icon: `data:image/svg+xml,${FAVICON_SVG}`,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#07050f] text-[#f5f3ff] antialiased selection:bg-[#7c4dff]/40 selection:text-white">
        {children}
      </body>
    </html>
  );
}