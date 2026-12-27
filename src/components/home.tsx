"use client";
import { Fragment } from "react";
import Link from "next/link";
import { useLang } from "./chrome";

export interface SeriesItem {
  series: string;
  parts: number;
  firstSlug: string;
  repo?: string;
  start: string;
  end: string;
  scheduled: boolean;
  summary: string;
}

type Lang = "pt" | "en";

// Editorial titles/descriptions per series slug; counts, dates, repo and
// links come from the article files (see src/app/page.tsx).
const SERIES_COPY: Record<string, Record<Lang, { title: string; desc: string }>> = {
  "trade-recon": {
    pt: {
      title: "trade-recon: reconciliação que pega o erro antes do fechamento",
      desc: "O que uma reconciliação de operações realmente precisa capturar, um núcleo que não conhece FastAPI nem Kafka, matching em duas passadas e testes como especificação.",
    },
    en: {
      title: "trade-recon: reconciliation that catches the error before close",
      desc: "What a trade reconciliation actually has to capture, a core that knows neither FastAPI nor Kafka, two-pass matching and tests as specification.",
    },
  },
  "payments-grpc-lab": {
    pt: {
      title: "payments-grpc-lab: dinheiro que se move uma única vez",
      desc: "O timeout é a parte difícil: idempotência em duas camadas, REST na borda e gRPC no núcleo, deadlines, retries seguros e um ledger de partidas dobradas.",
    },
    en: {
      title: "payments-grpc-lab: money that moves exactly once",
      desc: "The timeout is the hard part: idempotency in two layers, REST at the edge and gRPC at the core, deadlines, safe retries and a double-entry ledger.",
    },
  },
  "market-events-go": {
    pt: {
      title: "market-events-go: posições que não contam duas vezes",
      desc: "Eventos de mercado duplicados, outbox transacional e testes contra PostgreSQL, Kafka e S3 de verdade, em Go.",
    },
    en: {
      title: "market-events-go: positions that never count twice",
      desc: "Duplicate market events, a transactional outbox and tests against real PostgreSQL, Kafka and S3, in Go.",
    },
  },
  "ledgerpilot": {
    pt: {
      title: "ledgerpilot: um copiloto financeiro que lê livre e pede aprovação antes de escrever",
      desc: "Agente de contabilidade com ferramentas MCP, aprovações registradas e avaliações que rodam sem chave de API.",
    },
    en: {
      title: "ledgerpilot: a finance copilot that reads freely and asks before it writes",
      desc: "A bookkeeping agent with MCP tools, recorded approvals and evals that run without an API key.",
    },
  },
  "crypto-conversion-lab": {
    pt: {
      title: "crypto-conversion-lab: deixar um agente mover dinheiro com segurança",
      desc: "Próxima série do calendário: cotações em Decimal, execução idempotente e avaliações de guardrails que tentam quebrar a mesa.",
    },
    en: {
      title: "crypto-conversion-lab: letting an agent move money safely",
      desc: "Next series on the calendar: Decimal quotes, idempotent execution and guardrail evals that try to break the desk.",
    },
  },
};

type Cred = string | { readonly t: string; readonly href: string };

const OCI_ARCHITECT = "https://catalog-education.oracle.com/ords/certview/sharebadge?id=E4AAD60C11791E762BFAAA8E5E2DE4D5761AAA388B63FF1312F50F805ADEF732";
const OCI_FOUNDATIONS = "https://catalog-education.oracle.com/ords/certview/sharebadge?id=FA59304715D83BFF3BD05A0D04895F14C4585C5ED33D2BBFF70FAA842325C468";

function CredText({ item }: { item: Cred }) {
  return typeof item === "string" ? <>{item}</> : <a href={item.href}>{item.t}</a>;
}

const COPY = {
  pt: {
    kicker: "Francisco Nardi Filho · Senior Software Engineer",
    h1a: "Sistemas financeiros que fecham.",
    h1b: "IA que pede aprovação antes de escrever.",
    lead: "Sou Francisco Nardi Filho, engenheiro de software sênior. Construo backend, full-stack, cloud e IA aplicada para sistemas onde dinheiro e registros precisam bater: pagamentos, reconciliação, eventos de mercado e agentes com guardrails. Cada série publicada aqui vem com o código executável que a sustenta.",
    ctaSeries: "Ler as séries",
    ctaProjects: "Ver os projetos",
    credLine: [
      "12+ anos de engenharia",
      "M.Sc. em Ciência da Computação, UNICAMP",
      { t: "Oracle Cloud Architect Associate", href: OCI_ARCHITECT },
      { t: "Oracle Cloud Foundations Associate", href: OCI_FOUNDATIONS },
      "ANBIMA C-Pro R e CPA",
      "Remoto do Brasil, UTC-3, com boa sobreposição com as Américas",
      "Cidadanias brasileira e italiana (UE)",
    ],
    paths: [
      { t: "Leitor técnico", h: "Problema, desenho e código", d: "Séries em partes, cada uma nascida de um laboratório executável: o erro que ela evita, a decisão de desenho e os testes que provam.", go: "Começar pelas séries →", href: "#series" },
      { t: "Recrutador", h: "Trajetória e credenciais", d: "Backend, full-stack, cloud e IA aplicada a sistemas financeiros, remoto do Brasil. O resumo completo está no CV.", go: "Ver o CV (EN) →", href: "/cv/enus.html" },
      { t: "Cliente", h: "Um problema concreto", d: "Pagamentos que não podem duplicar, reconciliação que precisa fechar, agente de IA que não pode escrever sem aprovação.", go: "Como contratar →", href: "#contratacao" },
    ],
    seriesKicker: "Séries em destaque",
    seriesSub: "Artigos em inglês, com o repositório ao lado",
    allSeries: "Todas as séries →",
    parts: (n: number) => `${n} partes`,
    scheduledTag: "Programada",
    from: "a partir de",
    code: "código",
    projectsKicker: "Projetos com prova",
    projectsSub: "Demo, código e série, sempre nesta ordem",
    githubOrg: "GitHub da NardiTech →",
    problem: "Problema",
    proof: "Prova",
    demo: "demo",
    series: "série",
    projects: [
      {
        n: "01", area: "IA aplicada", name: "LedgerPilot",
        problem: "Agente financeiro que lê, propõe e só escreve depois de aprovação humana registrada.",
        proof: "Demo ao vivo sem conta, com dados de exemplo e o fluxo de aprovação antes da escrita.",
        stack: "Python · agentes com guardrails · trilha de auditoria",
        demo: "https://ledgerpilot.apps.grok.bot/preview",
        code: "https://github.com/narditech/ledgerpilot",
        seriesSlug: "ledgerpilot" as string | null,
      },
      {
        n: "02", area: "Mercado de capitais", name: "trade-recon",
        problem: "Reconciliar operações e posições ao centavo, com divergência explicável, não só detectada.",
        proof: "Série em seis partes, do problema de negócio à infraestrutura, com testes como especificação.",
        stack: "Python · FastAPI · Kafka · PostgreSQL",
        demo: null as string | null,
        code: "https://github.com/narditech/trade-recon",
        seriesSlug: "trade-recon",
      },
      {
        n: "03", area: "Pagamentos", name: "payments-grpc-lab",
        problem: "Transferência que dá timeout no cliente e mesmo assim precisa acontecer exatamente uma vez.",
        proof: "Idempotência em duas camadas e ledger de partidas dobradas, com os limites honestos escritos.",
        stack: "gRPC · Redis · ledger · retries seguros",
        demo: null as string | null,
        code: "https://github.com/narditech/payments-grpc-lab",
        seriesSlug: "payments-grpc-lab",
      },
    ],
    compact: [
      { name: "market-events-go", d: "Eventos de mercado sem dupla contagem, outbox transacional em Go.", code: "https://github.com/narditech/market-events-go" },
      { name: "markets-trade-verify", d: "Verificação de operações de mercado com trilha de auditoria.", code: "https://github.com/narditech/markets-trade-verify" },
      { name: "lendloop", d: "Quadro de empréstimo de ferramentas do bairro, full-stack com Next.js.", code: "https://github.com/narditech/lendloop" },
    ],
    workKicker: "Como eu trabalho",
    workSub: "Princípios que os laboratórios demonstram",
    principles: [
      { t: "Idempotência antes de retry", d: "Timeout não é falha, é incerteza. A operação carrega a própria chave e o sistema garante o efeito uma única vez, como no payments-grpc-lab." },
      { t: "Trilha de auditoria por desenho", d: "Se dinheiro ou registro mudou, existe um porquê gravado junto: quem pediu, quem aprovou, o que foi escrito. Sem isso, reconciliação vira arqueologia." },
      { t: "Falha como caso de teste", d: "Duplicidade, atraso, queda no meio da escrita: os modos de falha entram na suíte antes de entrarem em produção, contra banco e fila de verdade." },
      { t: "IA propõe, humano aprova", d: "Agente lê e prepara; escrever em sistema financeiro exige aprovação humana registrada. É o desenho do LedgerPilot, não um slogan." },
    ],
    credKicker: "Credenciais e trajetória",
    cvLink: "CV completo (EN) →",
    credBio1: "é Senior Software Engineer, backend, full-stack, cloud e IA aplicada a sistemas financeiros. São mais de doze anos em software, com foco em sistemas financeiros desde 2020: pagamentos, reconciliação, eventos de mercado e assinatura digital.",
    credBio2: "A NardiTech existe desde 2022 como a casa desse trabalho: consultoria remota a partir do Brasil, com boa sobreposição de horário com as Américas, e este site como fonte de conhecimento, onde cada afirmação vem com o código que a sustenta.",
    expTitle: "Experiência",
    expItems: [
      "Bancos e instituições financeiras: operações de mercado, assinatura digital, reconciliação e pós-negociação.",
      "Consultorias e contratos internacionais remotos: backend e full-stack para clientes financeiros, incluindo votação de acionistas.",
      "Contratos independentes desde 2022, pela NardiTech, além de laboratórios de código aberto e artigos.",
    ],
    stackLabel: "Stack principal:",
    stack: "Python · C#/.NET · Go · Node.js · TypeScript · React · AWS · Azure · Oracle Cloud",
    domainsLabel: "Domínios de experiência:",
    domains: "pagamentos e Pix, reconciliação e pós-negociação, derivativos e câmbio, assinatura digital, votação de acionistas e agentes de IA com guardrails para operações financeiras.",
    credTitle: "Credenciais",
    credList: [
      "M.Sc. em Ciência da Computação, UNICAMP",
      { t: "Oracle Cloud Infrastructure Certified Architect Associate", href: OCI_ARCHITECT },
      { t: "Oracle Cloud Infrastructure Certified Foundations Associate", href: OCI_FOUNDATIONS },
      "ANBIMA C-Pro R e CPA",
      "PSPO I",
      "Português nativo · inglês avançado · espanhol intermediário · francês básico",
      "Cidadanias brasileira e italiana (UE)",
      "Remoto do Brasil, UTC-3",
    ],
    researchKicker: "Research",
    researchTitle: "Pesquisa em publicação programada",
    researchText: "As séries de pesquisa, sobre criptografia pós-quântica aplicada a pagamentos, seguem calendário próprio ao longo de janeiro de 2027. Os textos já estão acessíveis e as datas indicam a ordem de divulgação, sem esconder nada.",
    researchGo: "Abrir o Research →",
    hireKicker: "Contratação",
    hireTitle: "Porta comercial, sem promessa vaga",
    hireIntro: "Problemas que eu resolvo, com o mesmo desenho dos laboratórios publicados aqui:",
    hireItems: [
      "Pagamentos e transferências que não podem duplicar nem sumir no timeout.",
      "Reconciliação e fechamento que precisam bater ao centavo, com divergência explicável.",
      "Agentes de IA em operação financeira, com aprovação humana antes de qualquer escrita.",
      "Backend e full-stack de sistemas financeiros, do núcleo de domínio à borda da API.",
    ],
    hireFormats: "Formatos: projeto com escopo fechado, alocação remota em time existente ou revisão de arquitetura de um sistema que já está no ar.",
    hireCta: "Conversar sobre um projeto",
    hireNote: "Conte o problema em poucas linhas: o que precisa fechar, onde dói hoje e qual o prazo real. Respondo com leitura honesta de viabilidade, não com proposta genérica.",
  },
  en: {
    kicker: "Francisco Nardi Filho · Senior Software Engineer",
    h1a: "Financial systems that balance.",
    h1b: "AI that asks for approval before it writes.",
    lead: "I am Francisco Nardi Filho, a senior software engineer. I build backend, full-stack, cloud and applied AI for systems where money and records have to match: payments, reconciliation, market events and agents with guardrails. Every series published here ships with the runnable code behind it.",
    ctaSeries: "Read the series",
    ctaProjects: "See the projects",
    credLine: [
      "12+ years in software engineering",
      "M.Sc. in Computer Science, UNICAMP",
      { t: "Oracle Cloud Architect Associate", href: OCI_ARCHITECT },
      { t: "Oracle Cloud Foundations Associate", href: OCI_FOUNDATIONS },
      "ANBIMA C-Pro R and CPA certified",
      "Remote from Brazil, UTC-3, strong overlap with the Americas",
      "Brazilian and Italian (EU) citizenship",
    ],
    paths: [
      { t: "Technical reader", h: "Problem, design and code", d: "Series in parts, each born from a runnable lab: the error it avoids, the design decision and the tests that prove it.", go: "Start with the series →", href: "#series" },
      { t: "Recruiter", h: "Track record and credentials", d: "Backend, full-stack, cloud and applied AI for financial systems, remote from Brazil. The full summary is in the CV.", go: "See the CV →", href: "/cv/enus.html" },
      { t: "Client", h: "A concrete problem", d: "Payments that must not duplicate, reconciliation that has to close, an AI agent that must not write without approval.", go: "How to hire →", href: "#contratacao" },
    ],
    seriesKicker: "Featured series",
    seriesSub: "Articles in English, with the repository alongside",
    allSeries: "All series →",
    parts: (n: number) => `${n} parts`,
    scheduledTag: "Scheduled",
    from: "from",
    code: "code",
    projectsKicker: "Projects with proof",
    projectsSub: "Demo, code and series, always in this order",
    githubOrg: "NardiTech on GitHub →",
    problem: "Problem",
    proof: "Proof",
    demo: "demo",
    series: "series",
    projects: [
      {
        n: "01", area: "Applied AI", name: "LedgerPilot",
        problem: "A finance agent that reads, proposes and only writes after recorded human approval.",
        proof: "Live demo with no account, sample data and the approval-before-write flow.",
        stack: "Python · agents with guardrails · audit trail",
        demo: "https://ledgerpilot.apps.grok.bot/preview",
        code: "https://github.com/narditech/ledgerpilot",
        seriesSlug: "ledgerpilot" as string | null,
      },
      {
        n: "02", area: "Capital markets", name: "trade-recon",
        problem: "Reconciling trades and positions to the cent, with breaks that are explainable, not just detected.",
        proof: "A six-part series, from the business problem to the infrastructure, with tests as specification.",
        stack: "Python · FastAPI · Kafka · PostgreSQL",
        demo: null as string | null,
        code: "https://github.com/narditech/trade-recon",
        seriesSlug: "trade-recon",
      },
      {
        n: "03", area: "Payments", name: "payments-grpc-lab",
        problem: "A transfer that times out on the client and still has to happen exactly once.",
        proof: "Idempotency in two layers and a double-entry ledger, with the honest limits written down.",
        stack: "gRPC · Redis · ledger · safe retries",
        demo: null as string | null,
        code: "https://github.com/narditech/payments-grpc-lab",
        seriesSlug: "payments-grpc-lab",
      },
    ],
    compact: [
      { name: "market-events-go", d: "Market events without double counting, transactional outbox in Go.", code: "https://github.com/narditech/market-events-go" },
      { name: "markets-trade-verify", d: "Market trade verification with an audit trail.", code: "https://github.com/narditech/markets-trade-verify" },
      { name: "lendloop", d: "Neighborhood tool-lending board, full-stack with Next.js.", code: "https://github.com/narditech/lendloop" },
    ],
    workKicker: "How I work",
    workSub: "Principles the labs demonstrate",
    principles: [
      { t: "Idempotency before retry", d: "A timeout is not a failure, it is uncertainty. The operation carries its own key and the system guarantees the effect exactly once, as in payments-grpc-lab." },
      { t: "Audit trail by design", d: "If money or a record changed, the why is recorded with it: who asked, who approved, what was written. Without that, reconciliation becomes archaeology." },
      { t: "Failure as a test case", d: "Duplicates, delays, a crash mid-write: failure modes enter the suite before they enter production, against a real database and queue." },
      { t: "AI proposes, a human approves", d: "The agent reads and prepares; writing to a financial system requires recorded human approval. That is the LedgerPilot design, not a slogan." },
    ],
    credKicker: "Credentials and track record",
    cvLink: "Full CV →",
    credBio1: "is a Senior Software Engineer: backend, full-stack, cloud and applied AI for financial systems. More than twelve years in software, with a focus on financial systems since 2020: payments, reconciliation, market events and digital signature.",
    credBio2: "NardiTech has existed since 2022 as the home of this work: remote consulting from Brazil, with strong time-zone overlap with the Americas, and this site as a knowledge source where every claim ships with the code behind it.",
    expTitle: "Experience",
    expItems: [
      "Banks and financial institutions: trade operations, digital signature, reconciliation and post-trade.",
      "Consulting and international remote contracts: backend and full-stack for financial clients, including shareholder voting.",
      "Independent contracts since 2022, through NardiTech, plus open-source labs and articles.",
    ],
    stackLabel: "Core stack:",
    stack: "Python · C#/.NET · Go · Node.js · TypeScript · React · AWS · Azure · Oracle Cloud",
    domainsLabel: "Domains of experience:",
    domains: "payments and Pix, reconciliation and post-trade, derivatives and FX, digital signature, shareholder voting and AI agents with guardrails for financial operations.",
    credTitle: "Credentials",
    credList: [
      "M.Sc. in Computer Science, UNICAMP",
      { t: "Oracle Cloud Infrastructure Certified Architect Associate", href: OCI_ARCHITECT },
      { t: "Oracle Cloud Infrastructure Certified Foundations Associate", href: OCI_FOUNDATIONS },
      "ANBIMA C-Pro R and CPA",
      "PSPO I",
      "Portuguese native · English advanced · Spanish intermediate · French basic",
      "Brazilian and Italian (EU) citizenship",
      "Remote from Brazil, UTC-3",
    ],
    researchKicker: "Research",
    researchTitle: "Research on a scheduled calendar",
    researchText: "The research series, on post-quantum cryptography applied to payments, follow their own calendar through January 2027. The texts are already accessible and the dates mark the disclosure order, with nothing hidden.",
    researchGo: "Open Research →",
    hireKicker: "Hiring",
    hireTitle: "A commercial door, no vague promises",
    hireIntro: "Problems I solve, with the same design as the labs published here:",
    hireItems: [
      "Payments and transfers that must not duplicate or vanish in a timeout.",
      "Reconciliation and closing that have to match to the cent, with explainable breaks.",
      "AI agents in financial operations, with human approval before any write.",
      "Backend and full-stack for financial systems, from the domain core to the API edge.",
    ],
    hireFormats: "Formats: a fixed-scope project, remote allocation into an existing team, or an architecture review of a system already in production.",
    hireCta: "Talk about a project",
    hireNote: "Tell me the problem in a few lines: what has to close, where it hurts today and what the real deadline is. I reply with an honest read on feasibility, not a generic proposal.",
  },
} as const;

function fmtRange(start: string, end: string, lang: Lang): string {
  const fmt = (iso: string) =>
    new Date(iso + "T12:00:00Z").toLocaleDateString(lang === "pt" ? "pt-BR" : "en-US", {
      day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
    });
  return start === end ? fmt(start) : `${fmt(start)} – ${fmt(end)}`;
}

export default function Home({
  featured,
  nextScheduled,
  seriesLinks,
}: {
  featured: SeriesItem[];
  nextScheduled: SeriesItem | null;
  seriesLinks: Record<string, string>;
}) {
  const { lang } = useLang();
  const l: Lang = lang === "en" ? "en" : "pt";
  const c = COPY[l];
  const seriesCards = nextScheduled ? [...featured, nextScheduled] : featured;

  return (
    <main id="main">
      <section className="hero"><div className="w">
        <p className="kicker">{c.kicker}</p>
        <h1>{c.h1a} <em>{c.h1b}</em></h1>
        <p className="lead">{c.lead}</p>
        <div className="row">
          <Link href="#series" className="btn">{c.ctaSeries} →</Link>
          <Link href="#projetos" className="btn ghost">{c.ctaProjects}</Link>
        </div>
        <p className="cred-line">
          {c.credLine.map((item: Cred, i) => (
            <Fragment key={i}>{i > 0 && "  ·  "}<CredText item={item} /></Fragment>
          ))}
        </p>
      </div></section>

      <section className="paths-section"><div className="w">
        <div className="paths">
          {c.paths.map((p) => (
            <Link key={p.t} href={p.href} className="path-card">
              <span className="meta-line">{p.t}</span>
              <h3>{p.h}</h3>
              <p>{p.d}</p>
              <span className="go">{p.go}</span>
            </Link>
          ))}
        </div>
      </div></section>

      <section id="series" className="alt"><div className="w">
        <div className="section-head">
          <div>
            <p className="kicker">{c.seriesKicker}</p>
            <h2>{c.seriesSub}</h2>
          </div>
          <Link href="/articles/" className="btn ghost">{c.allSeries}</Link>
        </div>
        <div className="index">
          {seriesCards.map((s) => {
            const copy = SERIES_COPY[s.series]?.[l];
            return (
              <article key={s.series} className="index-row">
                <span className="num">{s.scheduled ? "→" : "§"}</span>
                <span>
                  <span className="meta-line" style={{ display: "block" }}>
                    {c.parts(s.parts)} ·{" "}
                    {s.scheduled ? `${c.from} ${fmtRange(s.start, s.start, l)}` : fmtRange(s.start, s.end, l)}
                    {" "}<span className="lang-tag">EN</span>
                    {s.scheduled && <span className="sched-tag">{c.scheduledTag}</span>}
                  </span>
                  <h3>
                    <Link href={`/articles/${s.firstSlug}/`} className="series-title">
                      {copy?.title ?? s.series}
                    </Link>
                  </h3>
                  <p>{copy?.desc ?? s.summary}</p>
                </span>
                <span className="side stack-line">
                  {s.repo && (
                    <a href={s.repo} target="_blank" rel="noopener noreferrer">
                      {s.repo.replace("https://github.com/", "github.com/")} ↗
                    </a>
                  )}
                </span>
              </article>
            );
          })}
        </div>
      </div></section>

      <section id="projetos"><div className="w">
        <div className="section-head">
          <div>
            <p className="kicker">{c.projectsKicker}</p>
            <h2>{c.projectsSub}</h2>
          </div>
          <a href="https://github.com/narditech" target="_blank" rel="noopener noreferrer" className="btn ghost">
            {c.githubOrg}
          </a>
        </div>
        <div className="project-grid">
          {c.projects.map((p) => {
            const slug = p.seriesSlug ? seriesLinks[p.seriesSlug] : undefined;
            return (
              <article key={p.name} className="project-card">
                <span className="meta-line">{p.n} · {p.area}</span>
                <h3>{p.name}</h3>
                <p><b>{c.problem}.</b> {p.problem}</p>
                <p><b>{c.proof}.</b> {p.proof}</p>
                <p className="stack-line">{p.stack}</p>
                <p className="project-links">
                  {p.demo && <a href={p.demo} target="_blank" rel="noopener noreferrer">{c.demo} ↗</a>}
                  <a href={p.code} target="_blank" rel="noopener noreferrer">{c.code} ↗</a>
                  <Link href={slug ? `/articles/${slug}/` : "/articles/"}>{c.series} →</Link>
                </p>
              </article>
            );
          })}
        </div>
        <div className="index compact-index">
          {c.compact.map((p) => (
            <a key={p.name} href={p.code} target="_blank" rel="noopener noreferrer" className="index-row compact-row">
              <span className="num">·</span>
              <span><h3>{p.name}</h3><p>{p.d}</p></span>
              <span className="side"><span className="go">{c.code} →</span></span>
            </a>
          ))}
        </div>
      </div></section>

      <section id="como-trabalho" className="alt"><div className="w">
        <p className="kicker">{c.workKicker}</p>
        <h2>{c.workSub}</h2>
        <div className="principles">
          {c.principles.map((p, i) => (
            <article key={p.t} className="principle">
              <span className="num">{String(i + 1).padStart(2, "0")}</span>
              <h3>{p.t}</h3>
              <p>{p.d}</p>
            </article>
          ))}
        </div>
      </div></section>

      <section id="trajetoria"><div className="w">
        <div className="section-head">
          <div>
            <p className="kicker">{c.credKicker}</p>
            <h2>Francisco Nardi Filho</h2>
          </div>
          <a href="/cv/enus.html" className="btn ghost">{c.cvLink}</a>
        </div>
        <div className="cred-grid">
          <div>
            <p><b>Francisco Nardi Filho</b> {c.credBio1}</p>
            <p>{c.credBio2}</p>
            <h3>{c.expTitle}</h3>
            <ul className="hire-list">
              {c.expItems.map((item) => <li key={item}>{item}</li>)}
            </ul>
            <p><b>{c.stackLabel}</b> {c.stack}</p>
            <p><b>{c.domainsLabel}</b> {c.domains}</p>
          </div>
          <div className="cred-box">
            <h3>{c.credTitle}</h3>
            <ul>
              {c.credList.map((item: Cred, i) => <li key={i}><CredText item={item} /></li>)}
            </ul>
          </div>
        </div>
      </div></section>

      <section id="research" className="alt"><div className="w">
        <p className="kicker">{c.researchKicker}</p>
        <h2>{c.researchTitle}</h2>
        <p className="sub">{c.researchText}</p>
        {/* Absolute URL: the /research/ route lives on the published site
            but is not part of this repo snapshot yet. */}
        <a href="/research/" className="btn ghost">{c.researchGo}</a>
      </div></section>

      <section id="contratacao"><div className="w">
        <p className="kicker">{c.hireKicker}</p>
        <h2>{c.hireTitle}</h2>
        <p className="sub">{c.hireIntro}</p>
        <ul className="hire-list">
          {c.hireItems.map((item) => <li key={item}>{item}</li>)}
        </ul>
        <p className="hire-formats">{c.hireFormats}</p>
        <div className="row">
          <a href="mailto:francisco@narditech.com" className="btn">{c.hireCta} →</a>
        </div>
        <p className="hire-note">{c.hireNote}{" "}
          <a href="mailto:francisco@narditech.com">francisco@narditech.com</a>
        </p>
      </div></section>
    </main>
  );
}
