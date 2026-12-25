import type { Metadata } from "next";
import Link from "next/link";
import { fmtDate } from "@/lib/articles";
import { getResearch, RESEARCH_SERIES } from "@/lib/research";

export const metadata: Metadata = {
  title: "Research",
  description: "Open-standards applied research from Nardi Tech: post-quantum cryptography for financial infrastructure and digital-asset custody.",
  alternates: { canonical: "/research/" },
  openGraph: { type: "website", siteName: "Nardi Tech", url: "https://narditech.com/research/",
    title: "Research | Nardi Tech",
    description: "Open-standards applied research from Nardi Tech: post-quantum cryptography for financial infrastructure and digital-asset custody." },
};

export default function ResearchPage() {
  const all = getResearch();
  const known = RESEARCH_SERIES.map((s) => s.id);
  const extra = [...new Set(all.map((a) => a.series))].filter((s) => !known.includes(s));
  const series = [...RESEARCH_SERIES, ...extra.map((id) => ({ id, title: id, blurb: "" }))];
  return (
    <main id="main"><div className="w">
      <div className="page-head">
        <p className="kicker">Applied research</p>
        <h1>Research</h1>
        <p className="sub">Nardi Tech’s open-standards applied research track studies post-quantum cryptography for financial infrastructure and digital-asset custody. The work uses public standards only — NIST FIPS 203, FIPS 204, FIPS 205, and ETSI GS QKD 014 — and publishes the Go labs that produced the measurements. {all.length} articles in {series.filter((s) => all.some((a) => a.series === s.id)).length} series.</p>
      </div>
      {series.map((s) => {
        const items = all.filter((a) => a.series === s.id).sort((a, b) => a.part - b.part);
        if (items.length === 0) return null;
        return (
          <section key={s.id} id={s.id} style={{ borderTop: 0, paddingTop: 0 }}>
            <div className="series-head">
              <h2>{s.title}</h2>
              <span className="count">{items.length} parts · {fmtDate(items[0].date)} — {fmtDate(items[items.length - 1].date)}</span>
              {items[0].repo && <a className="back-link" href={items[0].repo} target="_blank" rel="noopener noreferrer">{items[0].repo.replace("https://", "")} ↗</a>}
            </div>
            {s.blurb && <p className="sub" style={{ marginTop: "1rem" }}>{s.blurb}</p>}
            <div className="index" style={{ marginTop: "1.2rem" }}>
              {items.map((a) => (
                <Link key={a.slug} href={`/research/${a.slug}/`} className="index-row">
                  <span className="num">{String(a.part).padStart(2, "0")}</span>
                  <span>
                    <span className="meta-line" style={{ display: "block" }}>
                      Part {a.part} · {fmtDate(a.date)} · {a.readingMinutes} min read
                    </span>
                    <h3>{a.title}</h3><p>{a.summary}</p>
                  </span>
                  <span className="side"><span className="go">Read →</span></span>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div></main>
  );
}
