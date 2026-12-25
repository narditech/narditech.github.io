import { getArticles } from "@/lib/articles";
import { getResearch } from "@/lib/research";
export const dynamic = "force-static";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function GET() {
  const items = [
    ...getArticles().map((a) => ({ ...a, href: `https://narditech.com/articles/${a.slug}/` })),
    ...getResearch().map((a) => ({ ...a, href: `https://narditech.com/research/${a.slug}/` })),
  ].sort((a, b) => b.date.localeCompare(a.date)).map((a) => `
    <item>
      <title>${esc(a.title)}</title>
      <link>${a.href}</link>
      <guid isPermaLink="true">${a.href}</guid>
      <description>${esc(a.summary)}</description>
      <pubDate>${new Date(a.date + "T12:00:00Z").toUTCString()}</pubDate>
      <category>${esc(a.series)}</category>
    </item>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Nardi Tech — Articles</title>
    <link>https://narditech.com/articles/</link>
    <description>Articles from Nardi Tech.</description>
    <language>en</language>
    <atom:link href="https://narditech.com/feed.xml" rel="self" type="application/rss+xml"/>${items}
  </channel>
</rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
