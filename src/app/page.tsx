import Home from "@/components/home";
import { getArticles, fmtDate } from "@/lib/articles";

export default function Page() {
  const writing = getArticles()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6)
    .map((a) => ({ slug: a.slug, title: a.title, summary: a.summary, date: fmtDate(a.date),
      series: a.series, part: a.part, readingMinutes: a.readingMinutes }));
  return <Home writing={writing} />;
}
