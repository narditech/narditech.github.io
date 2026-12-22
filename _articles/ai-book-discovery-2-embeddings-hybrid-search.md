---
title: "ai-book-discovery, part 2: embeddings, keywords, and hybrid search"
slug: ai-book-discovery-2-embeddings-hybrid-search
date: 2026-12-24
summary: "Semantic search finds meaning; BM25 finds exact terms. A catalog needs both, plus filters that respect rights and stock."
series: ai-book-discovery
part: 2
repo: https://github.com/narditech/ai-book-discovery-mvp
---
# Embeddings, keywords, and hybrid search

"A light, funny book about grief" contains almost no searchable keywords. The reader is describing a feeling and a tone, not a title. Keyword search over synopses will miss the right book if the synopsis says "a warm, witty novel about loss" instead. That gap is what embeddings close.

An embedding turns text into a vector of numbers positioned by meaning. Embed the catalog (synopsis, themes, tone, audience, comparables) and embed the reader's intent, and nearest neighbors in vector space are books about similar things in a similar register, even with zero shared words. In the [MVP](https://github.com/narditech/ai-book-discovery-mvp), embeddings are simulated with TF-IDF/cosine so it runs anywhere with minimal dependencies; in production that slot is a vector index. The interface is the same either way, which is the point of the exercise.

## Why hybrid, not pure semantic

Pure vector search has failure modes a publisher cannot accept:

- Exact terms matter: an author's name, a series title, an ISBN. BM25, the classic keyword ranking formula, is still the best tool for those.
- Hard constraints are not preferences: language, territory rights, format, and stock must filter, not merely influence a score. Recommending a book the reader cannot legally buy in their territory is worse than recommending nothing.
- Business signals deserve a vote: a title trending this week, an edition about to go out of print, a format readers keep asking for.

So retrieval is hybrid: semantic similarity for meaning, BM25 for precision, structured filters for rights/format/stock, then reranking that blends relevance with trend and demand signals. Each stage is inspectable. When a recommendation is wrong, you can ask which stage produced it, which is more than you can say for a single opaque model call.

## Metadata is a strategic asset

Chunking and metadata decide retrieval quality before any model runs. A synopsis chunked with its themes, tone, audience, and comparables attached retrieves far better than raw text alone. This reframes an old publishing chore: metadata quality is no longer back-office hygiene, it is the difference between being recommended and being invisible. Enrichment pipelines that generate and validate that metadata, idempotently, so they can be rerun safely without duplication, are core product infrastructure.

In part 3: grounding, so the assistant can only recommend books that exist.
