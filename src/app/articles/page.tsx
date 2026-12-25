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
      <SeriesIndex series={series} />
    </div></main>
  );
}
