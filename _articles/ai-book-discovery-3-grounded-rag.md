---
title: "ai-book-discovery, part 3: grounded RAG, or never invent a book"
slug: ai-book-discovery-3-grounded-rag
date: 2026-12-25
summary: "A recommendation engine that invents a title destroys trust in one answer. Grounding and validation prevent it."
series: ai-book-discovery
part: 3
repo: https://github.com/narditech/ai-book-discovery-mvp
---
# Grounded RAG, or never invent a book

Ask a language model for book recommendations without retrieval and it will, sooner or later, invent a plausible title by a real author, or a real title with a wrong price. For a publisher, one invented book in an answer is not a rounding error; it is the moment readers stop trusting the channel.

Retrieval-augmented generation (RAG) fixes the shape of the problem: retrieve real catalog records first, then let the model compose an answer only from what was retrieved. Grounding is the discipline around it:

- The model may cite only titles, authors, prices, and stock that the retrieval layer returned, identified by real catalog IDs.
- Structured outputs, validated against a schema (in the MVP, Pydantic v2), so an AI response becomes a typed object before it becomes a page or an API response. Anything that fails validation fails closed, not creatively.
- Partial failure is normal: if stock lookup times out, recommend the book without a stock claim rather than guessing one.

This is where a backend background in financial systems transfers directly. Validated schemas, audit trails, idempotent writes, and "never invent a number" are the same instincts, pointed at a catalog instead of a ledger.

## Arbitration is human policy, executed by rules

Who decides between the most relevant book and the one with stock to move? Not the model alone. Humans define policy; business rules arbitrate rights, territory, format, and stock; the relevance score orders what survives; evaluations audit the outcome afterwards. That separation matters commercially and legally: rights and territory are not things to delegate to a probabilistic system, and author/narrator rights constrain what text and audio can be exposed or trained on. Guardrails and provenance are product requirements, not compliance afterthoughts.

## Cost, latency, and reruns

Catalog enrichment and embedding pipelines run over the whole backlist, repeatedly. They must be cacheable, idempotent, and resumable, or the bill and the duplication both grow. The MVP keeps this deliberately small (SQLite events, simulated embeddings), but the seams are where production concerns would attach.

In part 4: exposing the catalog to assistants through MCP, so retrieval happens inside their answers.
