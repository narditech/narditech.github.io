import fs from "node:fs";
import path from "node:path";
import { Marked } from "marked";
import hljs from "highlight.js/lib/core";
import go from "highlight.js/lib/languages/go";
import python from "highlight.js/lib/languages/python";
import bash from "highlight.js/lib/languages/bash";
import sql from "highlight.js/lib/languages/sql";
import yaml from "highlight.js/lib/languages/yaml";
import ini from "highlight.js/lib/languages/ini";
import makefile from "highlight.js/lib/languages/makefile";
import typescript from "highlight.js/lib/languages/typescript";
import csharp from "highlight.js/lib/languages/csharp";
import json from "highlight.js/lib/languages/json";

for (const [name, lang] of Object.entries({
  go, python, bash, sql, yaml, toml: ini, make: makefile,
  typescript, csharp, json,
})) hljs.registerLanguage(name, lang);

export interface Article {
  slug: string; title: string; date: string; summary: string;
  series: string; part: number; repo?: string; body: string; readingMinutes: number;
}

const DIR = path.join(process.cwd(), "content", "articles");

function parse(file: string): Article {
  const raw = fs.readFileSync(path.join(DIR, file), "utf8");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`Missing frontmatter: ${file}`);
  const fm: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, "$1");
  }
  const words = m[2].split(/\s+/).filter(Boolean).length;
  return {
    slug: fm.slug || file.replace(/\.md$/, ""),
    title: fm.title, date: fm.date, summary: fm.summary,
    series: fm.series, part: Number(fm.part || 0), repo: fm.repo || undefined,
    body: m[2], readingMinutes: Math.max(1, Math.round(words / 200)),
  };
}

export function getArticles(): Article[] {
  return fs.readdirSync(DIR).filter((f) => f.endsWith(".md")).map(parse)
    .sort((a, b) => a.series.localeCompare(b.series) || a.part - b.part);
}
export function getArticle(slug: string): Article | undefined {
  return getArticles().find((a) => a.slug === slug);
}
export function seriesOf(a: Article): Article[] {
  return getArticles().filter((x) => x.series === a.series).sort((x, y) => x.part - y.part);
}

export interface TocItem { id: string; text: string; level: number }
const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-");

export function renderArticle(body: string): { html: string; toc: TocItem[] } {
  const toc: TocItem[] = [];
  const marked = new Marked();
  marked.use({
    renderer: {
      heading({ tokens, depth }) {
        const text = tokens.map((t) => ("text" in t ? String(t.text) : "")).join("");
        const inner = this.parser.parseInline(tokens);
        if (depth === 1) return `<h1>${inner}</h1>`;
        const id = slugify(text);
        if (depth <= 3) toc.push({ id, text, level: depth });
        return `<h${depth} id="${id}">${inner}<a class="heading-anchor" href="#${id}" aria-label="Link to this section">#</a></h${depth}>`;
      },
      code({ text, lang }) {
        const highlighted = lang && hljs.getLanguage(lang)
          ? hljs.highlight(text, { language: lang }).value
          : text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
        return `<div class="code-block"><button type="button" class="copy-btn" data-copy aria-label="Copy code">Copy</button><pre><code class="hljs language-${lang || "text"}">${highlighted}</code></pre></div>`;
      },
    },
  });
  return { html: marked.parse(body) as string, toc };
}

export const fmtDate = (iso: string) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric", timeZone: "UTC",
  });
