"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { T, type Lang, type I18nKey } from "@/data/i18n";

// Concept B (2026-12-26): the site promises only PT and EN, the two
// languages the full journey sustains. Other dictionaries stay in
// src/data/i18n.ts but are no longer offered in the selector.
export type SiteLang = "pt" | "en";
const SITE_LANGS: { code: SiteLang; label: string }[] = [
  { code: "pt", label: "PT · Português" },
  { code: "en", label: "EN · English" },
];

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: I18nKey) => string }>({
  lang: "en", setLang: () => {}, t: (k) => T.en[k] ?? k,
});
export const useLang = () => useContext(Ctx);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  useEffect(() => {
    try {
      // English is the default (articles, Research, CV and channels are
      // in English); only an explicit saved choice overrides it.
      const saved = localStorage.getItem("narditech_lang_pref");
      if (saved === "pt" || saved === "en") setLangState(saved);
    } catch { /* keep EN */ }
  }, []);
  const setLang = (l: Lang) => {
    if (l !== "pt" && l !== "en") return;
    setLangState(l);
    try { localStorage.setItem("narditech_lang_pref", l); } catch { /* noop */ }
  };
  useEffect(() => {
    document.documentElement.lang = lang === "pt" ? "pt-BR" : "en";
    if (window.location.pathname === "/") {
      document.title = lang === "pt"
        ? "Nardi Tech · Sistemas financeiros que fecham. IA que pede aprovação antes de escrever."
        : "Nardi Tech · Financial systems that balance. AI that asks for approval before it writes.";
    }
  }, [lang]);
  const t = (k: I18nKey) => T[lang]?.[k] ?? T.en[k] ?? k;
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}

const NAV: Record<SiteLang, { href: string; label: string }[]> = {
  pt: [
    { href: "/articles/", label: "Artigos" },
    { href: "/#projetos", label: "Projetos" },
    { href: "/#research", label: "Research" },
    { href: "/#trajetoria", label: "Trajetória" },
    { href: "/#contratacao", label: "Contratação" },
  ],
  en: [
    { href: "/articles/", label: "Articles" },
    { href: "/#projetos", label: "Projects" },
    { href: "/#research", label: "Research" },
    { href: "/#trajetoria", label: "Track record" },
    { href: "/#contratacao", label: "Hiring" },
  ],
};

// Articles and Research are published in English, so their chrome is
// English too, whatever the saved home preference is.
function useChromeLang(): SiteLang {
  const { lang } = useLang();
  const pathname = usePathname() ?? "/";
  if (pathname.startsWith("/articles") || pathname.startsWith("/research")) return "en";
  return lang === "en" ? "en" : "pt";
}

export function SiteHeader() {
  const { setLang } = useLang();
  const [open, setOpen] = useState(false);
  const l = useChromeLang();
  const nav = NAV[l];
  const cta = l === "pt" ? "Conversar sobre um projeto" : "Talk about a project";
  return (
    <header className="site">
      <div className="w">
        <div className="bar">
          <Link href="/" className="brand" aria-label="Nardi Tech">
            <b>Nardi<span>.</span>Tech</b>
            <small>{l === "pt" ? "Sistemas financeiros · IA com guardrails" : "Financial systems · AI with guardrails"}</small>
          </Link>
          <nav className="main" aria-label="Main">
            {nav.map((n) => <Link key={n.href + n.label} href={n.href}>{n.label}</Link>)}
          </nav>
          <div className="ctl">
            <select className="lang" aria-label={l === "pt" ? "Idioma" : "Language"} value={l}
              onChange={(e) => setLang(e.target.value as Lang)}>
              {SITE_LANGS.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
            </select>
            <a href="mailto:francisco@narditech.com" className="btn small cta-desktop">{cta}</a>
            <button className="menu-btn" type="button" aria-expanded={open} aria-label="Menu"
              onClick={() => setOpen(!open)}>{open ? "✕" : "☰"}</button>
          </div>
        </div>
        {open && (
          <nav className="mobile-nav" aria-label="Mobile">
            {nav.map((n) => (
              <Link key={n.href + n.label} href={n.href} onClick={() => setOpen(false)}>{n.label}</Link>
            ))}
            <a href="mailto:francisco@narditech.com" onClick={() => setOpen(false)}>{cta}</a>
          </nav>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  const l = useChromeLang();
  const year = new Date().getFullYear();
  return (
    <footer className="site">
      <div className="w footer-grid">
        <div>
          <b>Nardi<span className="copper-dot">.</span>Tech</b>
          <span>
            {l === "pt"
              ? "Fonte de conhecimento com código executável, de Francisco Nardi Filho. Sistemas financeiros que fecham, IA que pede aprovação."
              : "A knowledge source with runnable code, by Francisco Nardi Filho. Financial systems that balance, AI that asks for approval."}
          </span>
        </div>
        <nav aria-label={l === "pt" ? "Conteúdo" : "Content"}>
          <span className="footer-head">{l === "pt" ? "Conteúdo" : "Content"}</span>
          <Link href="/articles/">{l === "pt" ? "Artigos" : "Articles"}</Link>
          <a href="/research/">Research</a>
          <a href="/feed.xml">RSS</a>
          <a href="/cv/enus.html">CV (EN)</a>
          <a href="/ai-engineer/">{l === "pt" ? "Guia AI Engineer" : "AI Engineer guide"}</a>
        </nav>
        <nav aria-label={l === "pt" ? "Canais" : "Channels"}>
          <span className="footer-head">{l === "pt" ? "Canais" : "Channels"}</span>
          <a href="https://github.com/narditech" target="_blank" rel="noopener noreferrer">GitHub</a>
          <a href="https://linkedin.com/in/francisnardi" target="_blank" rel="noopener noreferrer">LinkedIn</a>
          <a href="https://www.instagram.com/narditech.global/" target="_blank" rel="noopener noreferrer">Instagram</a>
          <a href="mailto:francisco@narditech.com">{l === "pt" ? "E-mail" : "Email"}</a>
        </nav>
      </div>
      <div className="w footer-base">
        <span>© {year} Nardi Tech · Francisco Nardi Filho</span>
        <span>{l === "pt" ? "Remoto do Brasil, UTC-3" : "Remote from Brazil, UTC-3"}</span>
        <span>
          {l === "pt"
            ? "Artigos e Research em inglês; esta página em português"
            : "Articles and Research in English"}
        </span>
      </div>
    </footer>
  );
}
