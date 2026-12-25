"use client";
import Link from "next/link";
import { useLang } from "./chrome";
import type { I18nKey } from "@/data/i18n";

export interface WritingItem { slug: string; title: string; summary: string; date: string; series: string; part: number; readingMinutes: number }

const capabilities: { n: string; t: I18nKey; d: I18nKey; stack: string[] }[] = [
  { n: "01", t: "a1t", d: "a1d", stack: ["Python (FastAPI)", "Go", "Apache Kafka", "PostgreSQL (asyncpg)"] },
  { n: "02", t: "a2t", d: "a2d", stack: [".NET Core (C#)", "Capital Markets", "Derivatives & FX", "Reconciliation"] },
  { n: "03", t: "a3t", d: "a3d", stack: ["Optimization Algorithms", "Autonomous Systems", "Machine Learning", "Pydantic v2"] },
];
const engagements: { label?: I18nKey; labelText?: string; meta: I18nKey; t: I18nKey; d: I18nKey; stack: string[] }[] = [
  { label: "k1b", meta: "k1m", t: "k1t", d: "k1d", stack: ["Python (FastAPI/Flask)", "Apache Kafka", "PostgreSQL (asyncpg)", "AWS (Lambda/S3/Boto3)", "Jenkins & GitFlow", "pytest (90%+ Coverage)"] },
  { labelText: "Markets Operations Technology", meta: "k2m", t: "k2t", d: "k2d", stack: [".NET Core (C#)", "Python", "React + TypeScript", "SQL Server & PostgreSQL", "Clean Architecture"] },
  { label: "k3b", meta: "k3m", t: "k3t", d: "k3d", stack: ["Go (Golang)", "Python", "Azure Service Bus", "React SPA", "Docker & Azure DevOps"] },
];
const labs: { href: string; label: string; t: I18nKey; d: I18nKey; go: I18nKey; stack: string[] }[] = [
  { href: "https://github.com/narditech/ledgerpilot", label: "github.com/narditech/ledgerpilot", t: "p7t", d: "p7d", go: "p_g", stack: ["Next.js", "TypeScript", "Claude API", "MCP", "LLM Evals", "Python", "PostgreSQL", "Stripe"] },
  { href: "https://github.com/narditech/trade-recon", label: "github.com/narditech/trade-recon", t: "p1t", d: "p1d", go: "p_g", stack: ["Python", "FastAPI", "Apache Kafka", "PostgreSQL / SQLite", "Terraform (AWS)", "90% coverage gate"] },
  { href: "https://github.com/narditech/markets-trade-verify", label: "github.com/narditech/markets-trade-verify", t: "p3t", d: "p3d", go: "p_g", stack: ["C# / .NET 8", "EF Core", "SQL Server", "Azure Service Bus", "xUnit", "React + TS"] },
  { href: "https://github.com/narditech/market-events-go", label: "github.com/narditech/market-events-go", t: "p4t", d: "p4d", go: "p_g", stack: ["Go", "Apache Kafka", "PostgreSQL", "AWS S3 + Lambda", "Terraform", "Testcontainers"] },
  { href: "https://github.com/narditech/payments-grpc-lab", label: "github.com/narditech/payments-grpc-lab", t: "p2t", d: "p2d", go: "p_g", stack: ["Python", "gRPC", "FastAPI", "DynamoDB", "Redis", "Docker"] },
  { href: "https://github.com/narditech/lendloop", label: "github.com/narditech/lendloop", t: "p8t", d: "p8d", go: "p_g", stack: ["Next.js", "TypeScript", "Convex", "Clerk", "n8n", "HMAC webhooks", "Vitest"] },
  { href: "https://github.com/narditech/cert-prep", label: "github.com/narditech/cert-prep", t: "p5t", d: "p5d", go: "p_g", stack: ["Python", "YAML", "LaTeX", "pytest", "GitHub Actions"] },
  { href: "/ai-engineer/", label: "narditech.com/ai-engineer", t: "p6t", d: "p6d", go: "p6g", stack: ["LLMs", "RAG", "AI Agents", "MCP", "Evals", "Claude API"] },
];
const stackCols: { h: I18nKey; items: string[] }[] = [
  { h: "c_1", items: ["Python (FastAPI, Flask)", "C# (.NET Core 6/8)", "Go (Golang)", "Pydantic v2 & AsyncIO", "lxml & XML Parsing"] },
  { h: "c_2", items: ["PostgreSQL (asyncpg)", "Apache Kafka", "Redis (Caching & Pub/Sub)", "Microsoft SQL Server", "Azure Service Bus"] },
  { h: "c_3", items: ["AWS (ECS, Lambda, S3, RDS)", "Microsoft Azure", "Docker & Kubernetes", "CI/CD (Jenkins, GitLab, Actions)", "SAST (SonarQube, Checkmarx)"] },
  { h: "c_4", items: ["React & TypeScript", "Angular", "TDD Methodology", "pytest & xUnit", "PSPO I (Scrum.org Certified)"] },
];
const model: { n: string; t: I18nKey; d: I18nKey }[] = [
  { n: "01", t: "e1t", d: "e1d" }, { n: "02", t: "e2t", d: "e2d" },
  { n: "03", t: "e3t", d: "e3d" }, { n: "04", t: "e4t", d: "e4d" },
];

export default function Home({ writing }: { writing: WritingItem[] }) {
  const { t } = useLang();
  const stats: [string, I18nKey][] = [["11+", "s1"], ["B2B", "s2"], ["Remote", "s3"], ["Tier-1", "s4"]];
  return (
    <main id="main">
      <section className="hero"><div className="w">
        <p className="kicker">{t("badge")}</p>
        <h1>{t("t1")} <em>{t("t2")}</em> {t("t3")}</h1>
        <p className="lead">{t("desc")}</p>
        <div className="row">
          <Link href="#contact" className="btn">{t("c1")} →</Link>
          <Link href="#track-record" className="btn ghost">{t("c2")}</Link>
        </div>
        <div className="stats">
          {stats.map(([v, k]) => <div key={k}><b>{v}</b><span>{t(k)}</span></div>)}
        </div>
      </div></section>

      {/* Writing surfaced prominently: existing article titles/summaries, no new copy */}
      <section id="writing" className="alt"><div className="w">
        <p className="kicker">Writing</p>
        <h2>Articles</h2>
        <div className="index">
          {writing.map((a, i) => (
            <Link key={a.slug} href={`/articles/${a.slug}/`} className="index-row">
              <span className="num">{String(i + 1).padStart(2, "0")}</span>
              <span>
                <span className="meta-line" style={{ display: "block" }}>{a.series} · Part {a.part} · {a.date} · {a.readingMinutes} min read</span>
                <h3>{a.title}</h3><p>{a.summary}</p>
              </span>
              <span className="side"><span className="go">Read →</span></span>
            </Link>
          ))}
        </div>
        <p style={{ marginTop: "1.6rem" }}><Link href="/articles/" className="btn ghost">Articles →</Link>{" "}
          <a href="/feed.xml" className="btn ghost">RSS</a></p>
      </div></section>

      <section id="solutions"><div className="w">
        <p className="kicker">{t("a0")}</p><h2>{t("a_t")}</h2><p className="sub">{t("a_s")}</p>
        <div className="index">
          {capabilities.map((c) => (
            <article key={c.n} className="index-row">
              <span className="num">{c.n}</span>
              <span><h3>{t(c.t)}</h3><p>{t(c.d)}</p></span>
              <span className="side stack-line">{c.stack.join("  ·  ")}</span>
            </article>
          ))}
        </div>
      </div></section>

      <section id="track-record" className="alt"><div className="w">
        <p className="kicker">{t("k0")}</p><h2>{t("k_t")}</h2><p className="sub">{t("k_s")}</p>
        <div className="index">
          {engagements.map((e, i) => (
            <article key={e.t} className="index-row">
              <span className="num">{String(i + 1).padStart(2, "0")}</span>
              <span>
                <span className="meta-line" style={{ display: "block" }}>
                  {e.label ? t(e.label) : e.labelText} · <span className="conf">{t(e.meta)}</span>
                </span>
                <h3>{t(e.t)}</h3><p>{t(e.d)}</p>
              </span>
              <span className="side stack-line">{e.stack.join("  ·  ")}</span>
            </article>
          ))}
        </div>
      </div></section>

      <section id="labs"><div className="w">
        <p className="kicker">{t("p0")}</p><h2>{t("p_t")}</h2><p className="sub">{t("p_s")}</p>
        <div className="index">
          {labs.map((l, i) => {
            const external = l.href.startsWith("http");
            return (
              <a key={l.href} href={l.href} className="index-row"
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                <span className="num">{String(i + 1).padStart(2, "0")}</span>
                <span>
                  <span className="meta-line" style={{ display: "block" }}>{l.label}</span>
                  <h3>{t(l.t)}</h3><p>{t(l.d)}</p><span className="go">{t(l.go)}</span>
                </span>
                <span className="side stack-line">{l.stack.join("  ·  ")}</span>
              </a>
            );
          })}
        </div>
      </div></section>

      <section id="architecture" className="alt"><div className="w">
        <p className="kicker">{t("t0")}</p><h2>{t("t_t")}</h2><p className="sub">{t("t_s")}</p>
        <div className="cols">
          {stackCols.map((c) => (
            <div key={c.h} className="col"><h3>{t(c.h)}</h3>
              <ul>{c.items.map((i) => <li key={i}>{i}</li>)}</ul></div>
          ))}
        </div>
      </div></section>

      <section id="leadership"><div className="w">
        <div className="leader">
          <p className="kicker">{t("l0")}</p>
          <h2>Francisco José Nardi Filho</h2>
          <p className="role">{t("l_r")}</p>
          <p>{t("l_b")}</p>
          <div className="cred"><span>{t("l_c1")}</span><span>{t("l_c2")}</span><span>{t("l_c3")}</span></div>
        </div>
      </div></section>

      <section id="engagement" className="alt"><div className="w">
        <p className="kicker">{t("em0")}</p><h2>{t("em_t")}</h2><p className="sub">{t("em_s")}</p>
        <div className="index">
          {model.map((m) => (
            <article key={m.n} className="index-row">
              <span className="num">{m.n}</span>
              <span><h3>{t(m.t)}</h3><p>{t(m.d)}</p></span><span />
            </article>
          ))}
        </div>
      </div></section>

      <section id="contact"><div className="w">
        <p className="kicker">{t("x0")}</p><h2>{t("x_t")}</h2><p className="sub">{t("x_s")}</p>
        <div className="contact-grid">
          <a href="mailto:francisco@narditech.com"><span><small>{t("x_e")}</small><b>francisco@narditech.com</b></span><span className="arrow">→</span></a>
          <a href="https://linkedin.com/in/francisnardi" target="_blank" rel="noopener noreferrer"><span><small>{t("x_l")}</small><b>{t("x_v")}</b></span><span className="arrow">↗</span></a>
          <a href="https://github.com/narditech" target="_blank" rel="noopener noreferrer"><span><small>{t("x_g")}</small><b>github.com/narditech</b></span><span className="arrow">↗</span></a>
          <a href="https://calendly.com/narditech/30min" target="_blank" rel="noopener noreferrer"><span><small>{t("x_c")}</small><b>{t("x_cv")}</b></span><span className="arrow">↗</span></a>
        </div>
      </div></section>
    </main>
  );
}
