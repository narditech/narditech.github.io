import type { Metadata } from "next";
import Link from "next/link";
import { getArticles, fmtDate } from "@/lib/articles";

export const metadata: Metadata = {
  title: "Articles",
  description: "Articles from Nardi Tech.",
  alternates: { canonical: "/articles/", types: { "application/rss+xml": "/feed.xml" } },
  openGraph: { type: "website", siteName: "Nardi Tech", url: "https://narditech.com/articles/",
    title: "Articles | Nardi Tech", description: "Articles from Nardi Tech." },
};

export default function ArticlesPage() {
  const all = getArticles();
  const series = [...new Set(all.map((a) => a.series))];
  return (
    <main id="main"><div className="w">
      <div className="page-head">
        <p className="kicker">Writing</p>
        <h1>Articles</h1>
        <p className="sub">{all.length} articles in {series.length} series. <a href="/feed.xml">RSS feed</a></p>
      </div>
      {series.map((s) => {
        const items = all.filter((a) => a.series === s).sort((a, b) => a.part - b.part);
        return (
          <section key={s} id={s} style={{ borderTop: 0, paddingTop: 0 }}>
            <div className="series-head">
              <h2>{s}</h2>
              <span className="count">{items.length} parts · {fmtDate(items[0].date)} — {fmtDate(items[items.length - 1].date)}</span>
              {items[0].repo && <a className="back-link" href={items[0].repo} target="_blank" rel="noopener noreferrer">{items[0].repo.replace("https://", "")} ↗</a>}
            </div>
            <div className="index" style={{ marginTop: "1.2rem" }}>
              {items.map((a) => (
                <Link key={a.slug} href={`/articles/${a.slug}/`} className="index-row">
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
