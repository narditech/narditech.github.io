import type { Metadata } from "next";
import { Fraunces, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { LangProvider, SiteHeader, SiteFooter } from "@/components/chrome";

const serif = Fraunces({ subsets: ["latin"], variable: "--font-serif", display: "swap" });
const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://narditech.com"),
  title: { default: "Nardi Tech · Sistemas financeiros que fecham. IA que pede aprovação antes de escrever.", template: "%s | Nardi Tech" },
  description: "Francisco Nardi Filho, Senior Software Engineer: backend, full-stack, cloud e IA aplicada a sistemas financeiros. Pagamentos, reconciliação, eventos de mercado e agentes com guardrails, cada série com o código executável que a sustenta.",
  alternates: { canonical: "/", types: { "application/rss+xml": "/feed.xml" } },
  openGraph: {
    type: "website", siteName: "Nardi Tech", url: "https://narditech.com/",
    title: "Nardi Tech · Sistemas financeiros que fecham. IA que pede aprovação antes de escrever.",
    description: "Backend, full-stack, cloud e IA aplicada a sistemas financeiros, com séries e laboratórios executáveis.",
  },
  twitter: { card: "summary" },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", name: "Nardi Tech", url: "https://narditech.com/",
      founder: { "@type": "Person", name: "Francisco Nardi Filho" },
      sameAs: ["https://github.com/narditech", "https://linkedin.com/in/francisnardi", "https://www.instagram.com/narditech.global/"] },
    { "@type": "Person", name: "Francisco Nardi Filho", url: "https://narditech.com/",
      jobTitle: "Senior Software Engineer",
      sameAs: ["https://github.com/narditech", "https://linkedin.com/in/francisnardi", "https://www.instagram.com/narditech.global/"] },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        {/* Cloudflare Web Analytics */}
        <script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "c876ec4b941044409edf9496acc0c2a6"}' />
        <LangProvider>
          <a className="skip" href="#main">Skip to content</a>
          <SiteHeader />
          {children}
          <SiteFooter />
        </LangProvider>
      </body>
    </html>
  );
}
