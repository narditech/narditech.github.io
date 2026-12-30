import type { Article } from "@/lib/articles";
import { RESEARCH_SERIES } from "@/lib/research";

export interface SeriesMeta {
  id: string;
  title: string;
  summary: string;
  tags?: string[];
  mostRead?: boolean;
}

/** Featured catalog order for /articles/. Unknown series append alphabetically. */
export const ARTICLE_SERIES: SeriesMeta[] = [
  {
    id: "trade-recon",
    title: "Trade Reconciliation Service",
    summary: "What a trade reconciliation has to catch before trades settle, and the rules that decide which single result each trade gets.",
    tags: ["Python", "FastAPI", "Apache Kafka", "PostgreSQL / SQLite", "Terraform (AWS)"],
    mostRead: true,
  },
  {
    id: "pix-django-lab",
    title: "Pix Django Lab",
    summary: "Pix settles in seconds, around the clock. When the response is lost, idempotency keys stand between a retry and a double payment.",
  },
  {
    id: "payments-grpc-lab",
    title: "Idempotent Payments API",
    summary: "A payment API is easy until the network times out. Exactly-once money movement is a design problem, not a retry setting.",
    tags: ["Python", "gRPC", "FastAPI", "DynamoDB", "Redis", "Docker"],
  },
  {
    id: "market-events-go",
    title: "Market Events Pipeline (Go)",
    summary: "Streams price ticks, fills and position updates through Kafka with an idempotent consumer, average-cost positions and a transactional outbox.",
    tags: ["Go", "Apache Kafka", "PostgreSQL", "AWS S3 + Lambda", "Terraform", "Testcontainers"],
    mostRead: true,
  },
  {
    id: "million-requests-lab",
    title: "A Million Requests on Three Clouds",
    summary: "The same Go service on AWS, Azure and Google Cloud, a million requests on each, and a check that no accepted event was lost.",
    tags: ["Go", "AWS Lambda + SQS + DynamoDB", "Azure Container Apps + Service Bus + Cosmos DB", "Google Cloud Run + Pub/Sub + Firestore"],
  },
  {
    id: "ledgerpilot",
    title: "LedgerPilot: AI Finance Copilot",
    summary: "A finance copilot that reads freely, asks before it writes, and keeps every tool call in a trace.",
    tags: ["Next.js", "TypeScript", "Claude API", "MCP", "LLM Evals", "Python", "PostgreSQL"],
  },
  {
    id: "markets-trade-verify",
    title: "Trade Verification Lab (.NET)",
    summary: "A trade exists twice: in your books and in the counterparty's. This lab compares the two and explains every difference.",
    tags: ["C# / .NET 8", "EF Core", "SQL Server", "Azure Service Bus", "xUnit", "React + TS"],
  },
  {
    id: "crypto-conversion-lab",
    title: "Crypto Conversion Lab",
    summary: "A conversion-desk API built on one stance: the AI agent is an untrusted caller, so every business rule lives server-side.",
  },
  {
    id: "powerapps-pix-migration-lab",
    title: "Power Apps Pix Migration",
    summary: "Low-code owns the internal UX; engineered services keep the money rules. A Pix lab shows where that line goes.",
  },
  {
    id: "lendloop",
    title: "LendLoop: Full-Stack Lending Board",
    summary: "A neighborhood tool-lending board, and where the rule that only the owner approves a loan really lives.",
    tags: ["Next.js", "TypeScript", "Convex", "Clerk", "n8n", "HMAC webhooks", "Vitest"],
  },
  {
    id: "ai-book-discovery",
    title: "AI Book Discovery",
    summary: "Readers increasingly ask an AI what to read next. Either your book is in that answer, or it does not exist.",
  },
];

export const RESEARCH_SERIES_META: SeriesMeta[] = RESEARCH_SERIES.map((s) => ({
  id: s.id,
  title: s.title,
  summary: s.blurb,
}));

export function seriesMeta(id: string, catalog: SeriesMeta[]): SeriesMeta {
  return catalog.find((s) => s.id === id) ?? { id, title: id, summary: "" };
}

export function orderedSeriesIds(articles: Article[], catalog: SeriesMeta[]): string[] {
  const present = [...new Set(articles.map((a) => a.series))];
  const known = catalog.map((s) => s.id).filter((id) => present.includes(id));
  const extra = present.filter((id) => !known.includes(id)).sort((a, b) => a.localeCompare(b));
  return [...known, ...extra];
}

export function partsInSeries(articles: Article[], seriesId: string): Article[] {
  return articles.filter((a) => a.series === seriesId).sort((a, b) => a.part - b.part);
}
