import type { Metadata } from "next";
import { SeriesIndex, type SeriesIndexGroup } from "@/components/series-index";
import { fmtDate } from "@/lib/articles";
import { getResearch } from "@/lib/research";
import { RESEARCH_SERIES_META, orderedSeriesIds, partsInSeries, seriesMeta } from "@/lib/series";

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
  const ids = orderedSeriesIds(all, RESEARCH_SERIES_META);
  const series: SeriesIndexGroup[] = ids.map((id) => {
    const items = partsInSeries(all, id);
    const meta = seriesMeta(id, RESEARCH_SERIES_META);
    return {
      id,
      title: meta.title,
      summary: meta.summary || items[0]?.summary || "",
      tags: meta.tags,
      repo: items[0]?.repo,
      dateRange: `${fmtDate(items[0].date)} — ${fmtDate(items[items.length - 1].date)}`,
      parts: items.map((a) => ({
        slug: a.slug,
        href: `/research/${a.slug}/`,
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
        <p className="kicker">Applied research</p>
        <h1>Research</h1>
        <p className="sub">Nardi Tech’s open-standards applied research track studies post-quantum cryptography for financial infrastructure and digital-asset custody. The work uses public standards only — NIST FIPS 203, FIPS 204, FIPS 205, and ETSI GS QKD 014 — and publishes the Go labs that produced the measurements. {all.length} articles in {series.length} series.</p>
      </div>
      <SeriesIndex series={series} />
    </div></main>
  );
}
