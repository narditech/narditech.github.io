import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getArticles, getArticle, seriesOf, renderArticle, fmtDate } from "@/lib/articles";

export function generateStaticParams() {
  return getArticles().map((a) => ({ slug: a.slug }));
}
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = getArticle((await params).slug);
  if (!a) return {};
  const url = `https://narditech.com/articles/${a.slug}/`;
  return {
    title: a.title, description: a.summary,
    alternates: { canonical: `/articles/${a.slug}/` },
    openGraph: { type: "article", siteName: "Nardi Tech", url, title: a.title,
      description: a.summary, publishedTime: a.date, authors: ["Francisco José Nardi Filho"] },
    twitter: { card: "summary", title: a.title, description: a.summary },
  };
}

const copyScript = `document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]');if(!b)return;var c=b.parentElement.querySelector('code');navigator.clipboard.writeText(c.innerText).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy'},1600)})});`;

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const a = getArticle((await params).slug);
  if (!a) notFound();
  const { html, toc } = renderArticle(a.body);
  const series = seriesOf(a);
  const idx = series.findIndex((x) => x.slug === a.slug);
  const prev = series[idx - 1], next = series[idx + 1];
  const jsonLd = {
    "@context": "https://schema.org", "@type": "TechArticle",
    headline: a.title, description: a.summary, datePublished: a.date,
    author: { "@type": "Person", name: "Francisco José Nardi Filho", url: "https://narditech.com/" },
    publisher: { "@type": "Organization", name: "Nardi Tech", url: "https://narditech.com/" },
    mainEntityOfPage: `https://narditech.com/articles/${a.slug}/`,
    isPartOf: { "@type": "CreativeWorkSeries", name: a.series },
  };
  return (
    <main id="main"><div className="w">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="article-wrap">
        <article>
          <header className="article-head">
            <p className="kicker"><Link href="/articles/">Articles</Link> / {a.series} · Part {a.part} of {series.length}</p>
            <h1>{a.title}</h1>
            <p className="article-summary">{a.summary}</p>
            <div className="article-meta">
              <time dateTime={a.date}>{fmtDate(a.date)}</time>
              <span>{a.readingMinutes} min read</span>
              <span>Francisco José Nardi Filho</span>
              {a.repo && <a href={a.repo} target="_blank" rel="noopener noreferrer">{a.repo.replace("https://", "")} ↗</a>}
            </div>
          </header>
          <div className="prose" style={{ marginTop: "2.2rem" }} dangerouslySetInnerHTML={{ __html: html }} />
          <script dangerouslySetInnerHTML={{ __html: copyScript }} />
          <nav className="series-nav" aria-label="In this series">
            <h2>In this series — {a.series}</h2>
            <ol>
              {series.map((x) => (
                <li key={x.slug}>
                  {x.slug === a.slug
                    ? <span className="current" aria-current="page"><span className="pn">{String(x.part).padStart(2, "0")}</span><span>{x.title}</span></span>
                    : <Link href={`/articles/${x.slug}/`}><span className="pn">{String(x.part).padStart(2, "0")}</span><span>{x.title}</span></Link>}
                </li>
              ))}
            </ol>
            <div className="prev-next">
              {prev ? <Link href={`/articles/${prev.slug}/`}><small>← Previous · Part {prev.part}</small><b>{prev.title}</b></Link> : <span />}
              {next && <Link className="next" href={`/articles/${next.slug}/`}><small>Next · Part {next.part} →</small><b>{next.title}</b></Link>}
            </div>
            <p style={{ marginTop: "2rem" }}><Link className="back-link" href="/articles/">All articles</Link>
              {"  ·  "}<a className="back-link" href="/feed.xml">RSS</a></p>
          </nav>
        </article>
        {toc.length > 2 && (
          <aside className="toc" aria-label="Table of contents">
            <h2>On this page</h2>
            <ol>{toc.map((t) => (
              <li key={t.id} className={t.level === 3 ? "lv3" : ""}><a href={`#${t.id}`}>{t.text}</a></li>
            ))}</ol>
          </aside>
        )}
      </div>
    </div></main>
  );
}
