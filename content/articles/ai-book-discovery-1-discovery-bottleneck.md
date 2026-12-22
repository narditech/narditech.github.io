---
title: "ai-book-discovery, part 1: the bottleneck moved to the answer"
slug: ai-book-discovery-1-discovery-bottleneck
date: 2026-12-22
summary: "Readers increasingly ask an AI what to read next. Either your book is in that answer, or it does not exist."
series: ai-book-discovery
part: 1
repo: https://github.com/narditech/ai-book-discovery-mvp
---
# The bottleneck moved to the answer

For a trade publisher, discovery used to mean a shelf, a search results page, or a recommendation carousel. Increasingly it means something else: a reader asks an AI assistant, "what should I read next?", and gets a short answer with two or three titles. Either your book is mentioned in that answer, or, for that reader, it does not exist.

This is sometimes called GEO or AEO: generative/answer-engine optimization. Classic SEO fought for a position in a list of links. The new fight is to be retrieved, cited, and recommended inside an answer. The mechanics are different, and they reward different engineering.

[ai-book-discovery-mvp](https://github.com/narditech/ai-book-discovery-mvp) is a small, runnable proof of concept I built to study this problem. Synthetic catalog, demo data only, no real publisher data. The scenario: a reader asks for "a light, funny book about grief." That request carries sensitive context. The assistant keeps that context; the publisher should receive only the minimum intent: theme and tone. Privacy by design is not a footnote here, it is the architecture.

## Why the catalog is the asset

A model cannot recommend what it cannot read. If a catalog is a pile of PDFs, inconsistent metadata, and marketing copy written only for humans, an AI assistant will reach for whatever is better described, often a competitor's title or a retailer's page. The fix is unglamorous and very much engineering:

- Rich, consistent metadata: themes, tone, audience, comparables, reading level.
- Structured data (schema.org `Book`, `Person`, `Offer`) so machines parse facts instead of guessing them.
- A semantically searchable index, so "light and funny about grief" matches meaning, not just keywords.
- Grounded retrieval, so recommendations cite real titles with real prices and stock, never invented ones.
- Evaluations that measure how often assistants actually recommend your titles for real reader questions.

The backlist is the treasure. A frontlist title gets a marketing push; a ten-year-old title with excellent metadata can be recommended next to this month's release, forever, at zero marginal cost. Discovery infrastructure is how the backlist earns.

## What this series covers

1. The discovery bottleneck and GEO (this part).
2. Embeddings and hybrid search over a catalog.
3. Grounded RAG: never invent a book.
4. An MCP catalog tool assistants can call.
5. Attribution and evals: did AI discovery convert?
6. Product signals: audiobook demand, low stock, the recurring reader.

In part 2: turning a catalog and a reader's intent into vectors, and why keywords still matter.
