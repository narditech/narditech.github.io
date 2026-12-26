import Home, { type SeriesItem } from "@/components/home";
import { getArticles } from "@/lib/articles";

// Editorial choice of featured series (concept B, approved 2026-12-26).
// Everything else (part count, dates, repo, first article) comes from the
// real article files, so the home does not age into stale hand-written data.
const FEATURED = ["trade-recon", "payments-grpc-lab", "market-events-go"];

function toSeriesItem(series: string, today: string): SeriesItem | null {
  const items = getArticles()
    .filter((a) => a.series === series)
    .sort((a, b) => a.part - b.part);
  if (items.length === 0) return null;
  return {
    series,
    parts: items.length,
    firstSlug: items[0].slug,
    repo: items[0].repo,
    start: items[0].date,
    end: items[items.length - 1].date,
    // A series whose first part is still in the future is scheduled:
    // shown with its real date visible, never hidden or re-dated.
    scheduled: items[0].date > today,
    summary: items[0].summary,
  };
}

export default function Page() {
  const today = new Date().toISOString().slice(0, 10);
  const allSeries = [...new Set(getArticles().map((a) => a.series))];

  const featured = FEATURED
    .map((s) => toSeriesItem(s, today))
    .filter((s): s is SeriesItem => s !== null && !s.scheduled);

  const nextScheduled = allSeries
    .filter((s) => !FEATURED.includes(s))
    .map((s) => toSeriesItem(s, today))
    .filter((s): s is SeriesItem => s !== null && s.scheduled)
    .sort((a, b) => a.start.localeCompare(b.start))[0] ?? null;

  // First-article slug per series, for project "series" links.
  const seriesLinks: Record<string, string> = {};
  for (const s of allSeries) {
    const item = toSeriesItem(s, today);
    if (item) seriesLinks[s] = item.firstSlug;
  }

  return <Home featured={featured} nextScheduled={nextScheduled} seriesLinks={seriesLinks} />;
}
