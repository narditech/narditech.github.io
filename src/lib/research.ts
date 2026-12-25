import fs from "node:fs";
import path from "node:path";
import type { Article } from "@/lib/articles";

export type { Article };

const DIR = path.join(process.cwd(), "content", "research");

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

export function getResearch(): Article[] {
  return fs.readdirSync(DIR).filter((f) => f.endsWith(".md")).map(parse)
    .sort((a, b) => a.series.localeCompare(b.series) || a.part - b.part);
}
export function getResearchArticle(slug: string): Article | undefined {
  return getResearch().find((a) => a.slug === slug);
}
export function researchSeriesOf(a: Article): Article[] {
  return getResearch().filter((x) => x.series === a.series).sort((x, y) => x.part - y.part);
}

export const RESEARCH_SERIES: { id: string; title: string; blurb: string }[] = [
  {
    id: "pqc-instant-payments-lab",
    title: "Post-Quantum Instant Payments",
    blurb: "Hybrid NIST FIPS 203 / FIPS 204 sealing of Pix- and TIPS-style payment instructions, with an ETSI GS QKD 014 key path and automatic PQC fallback.",
  },
  {
    id: "pqc-crypto-custody-lab",
    title: "Post-Quantum Crypto Custody",
    blurb: "Signature-size and throughput costs of ML-DSA-65 and SLH-DSA-SHA2-128f, plus a fail-closed commit-and-migrate custody state machine.",
  },
];
