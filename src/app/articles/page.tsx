import type { Metadata } from "next";
import { SeriesIndex, type SeriesIndexGroup } from "@/components/series-index";
import { getArticles, fmtDate } from "@/lib/articles";
import { ARTICLE_SERIES, orderedSeriesIds, partsInSeries, seriesMeta } from "@/lib/series";

export const metadata: Metadata = {
  title: "Articles",
  description: "Articles from Nardi Tech.",
  alternates: { canonical: "/articles/", types: { "application/rss+xml": "/feed.xml" } },
  openGraph: { type: "website", siteName: "Nardi Tech", url: "https://narditech.com/articles/",
    title: "Articles | Nardi Tech", description: "Articles from Nardi Tech." },
};

export default function ArticlesPage() {
  const all = getArticles();
  const today = new Date().toISOString().slice(0, 10);
  const ids = orderedSeriesIds(all, ARTICLE_SERIES);
  const series: SeriesIndexGroup[] = ids.map((id) => {
    const items = partsInSeries(all, id);
    const meta = seriesMeta(id, ARTICLE_SERIES);
    return {
      id,
      title: meta.title,
      summary: meta.summary || items[0]?.summary || "",
      tags: meta.tags,
      mostRead: meta.mostRead,
      repo: items[0]?.repo,
      dateRange: `${fmtDate(items[0].date)} — ${fmtDate(items[items.length - 1].date)}`,
      parts: items.map((a) => ({
        slug: a.slug,
        href: `/articles/${a.slug}/`,
        title: a.title,
        summary: a.summary,
        dateLabel: fmtDate(a.date),
        part: a.part,
        readingMinutes: a.readingMinutes,
        scheduled: a.date > today,
      })),
    };
  });
  return (
    <main id="main"><div className="w">
      <div className="page-head">
        <p className="kicker">Writing</p>
        <h1>Articles</h1>
        <p className="sub">{all.length} articles in {series.length} series. <a href="/feed.xml">RSS feed</a></p>
      </div>
      <section style={{ borderTop: 0, paddingTop: 0 }}>
        <div className="series-head">
          <h2>Guides</h2>
          <span className="count">long-form · PT</span>
        </div>
        <div className="index" style={{ marginTop: "1.2rem" }}>
          <a href="/ai-engineer/" className="index-row">
            <span className="num">G</span>
            <span>
              <span className="meta-line" style={{ display: "block" }}>
                Guide · Portuguese <span className="lang-tag">PT</span>
              </span>
              <h3>AI Engineer Interview Guide</h3>
              <p>The 15 concepts most asked in AI Engineer interviews, from transformers and RAG to agents, MCP, evals and production.</p>
            </span>
            <span className="side"><span className="go">Read the guide →</span></span>
          </a>
        </div>
      </section>
      <SeriesIndex series={series} />
    </div></main>
  );
}
