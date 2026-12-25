"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { T, LANGS, type Lang, type I18nKey } from "@/data/i18n";

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: I18nKey) => string }>({
  lang: "en", setLang: () => {}, t: (k) => T.en[k] ?? k,
});
export const useLang = () => useContext(Ctx);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("narditech_lang_pref") as Lang | null;
      if (saved && T[saved]) { setLangState(saved); return; }
      for (const l of navigator.languages ?? [navigator.language]) {
        const c = l.slice(0, 2).toLowerCase() as Lang;
        if (T[c]) { setLangState(c); break; }
      }
    } catch { /* keep EN */ }
  }, []);
  const setLang = (l: Lang) => {
    setLangState(l);
    try { localStorage.setItem("narditech_lang_pref", l); } catch { /* noop */ }
  };
  useEffect(() => {
    document.documentElement.lang = lang;
    if (window.location.pathname === "/") {
      document.title = T[lang].mt ?? document.title;
    }
  }, [lang]);
  const t = (k: I18nKey) => T[lang][k] ?? T.en[k] ?? k;
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}

export function SiteHeader() {
  const { lang, setLang, t } = useLang();
  const [open, setOpen] = useState(false);
  const nav: [string, I18nKey][] = [
    ["/#solutions", "n1"], ["/#track-record", "n2"], ["/#labs", "n6"],
    ["/#architecture", "n3"], ["/#leadership", "n4"], ["/#engagement", "n5"],
  ];
  return (
    <header className="site">
      <div className="w">
        <div className="bar">
          <Link href="/" className="brand" aria-label="Nardi Tech">
            <b>Nardi<span>.</span>Tech</b>
            <small>{t("sub")}</small>
          </Link>
          <nav className="main" aria-label="Main">
            {nav.map(([href, k]) => <Link key={k} href={href}>{t(k)}</Link>)}
            <Link href="/articles/">Articles</Link>
            <Link href="/research/">Research</Link>
          </nav>
          <div className="ctl">
            <select className="lang" aria-label="Language" value={lang}
              onChange={(e) => setLang(e.target.value as Lang)}>
              {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
            <Link href="/#contact" className="btn small cta-desktop">{t("cta")}</Link>
            <button className="menu-btn" type="button" aria-expanded={open} aria-label="Menu"
              onClick={() => setOpen(!open)}>{open ? "✕" : "☰"}</button>
          </div>
        </div>
        {open && (
          <nav className="mobile-nav" aria-label="Mobile">
            {nav.map(([href, k]) => (
              <Link key={k} href={href} onClick={() => setOpen(false)}>{t(k)}</Link>
            ))}
            <Link href="/articles/" onClick={() => setOpen(false)}>Articles</Link>
            <Link href="/research/" onClick={() => setOpen(false)}>Research</Link>
            <Link href="/#contact" onClick={() => setOpen(false)}>{t("cta")}</Link>
          </nav>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  const { t } = useLang();
  return (
    <footer className="site">
      <div className="w">
        <div>
          <b>NARDI TECH</b>
          <span>{t("f1")}</span>
          <div style={{ marginTop: ".6rem", display: "flex", gap: "1.2rem" }}>
            <Link href="/articles/">Articles</Link>
            <Link href="/research/">Research</Link>
            <a href="/feed.xml">RSS</a>
          </div>
        </div>
        <div>{t("f2")}</div>
      </div>
    </footer>
  );
}
