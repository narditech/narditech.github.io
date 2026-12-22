---
title: "ai-book-discovery, part 6: product signals and the recurring reader"
slug: ai-book-discovery-6-product-signals
date: 2026-12-28
summary: "Audiobook demand that does not exist yet, print running low by region, and a reader who comes back: signals a discovery loop surfaces for free."
series: ai-book-discovery
part: 6
repo: https://github.com/narditech/ai-book-discovery-mvp
---
# Product signals and the recurring reader

A discovery loop that only sells the book in front of it is underbuilt. The same events that prove conversion also surface product signals a publisher otherwise pays research firms to guess at.

In the [MVP demo](https://github.com/narditech/ai-book-discovery-mvp), the top recommendation for "light, funny book about grief" comes with reasons attached: semantic match, an e-book trend rising over 15 days, an audiobook demand signal (readers asking for a format that does not exist yet), and print stock running low in aggregate by region. Each is a decision waiting to happen:

- **Audiobook demand**: repeated requests for a nonexistent audiobook are a production signal, ranked by real reader intent rather than intuition. Digital audio is the growth format in trade publishing; knowing which backlist titles readers already want is money.
- **Low stock by region**: aggregate regional demand tells distribution where print is about to run out before it does, and which editions to reprint or retire.
- **Format and edition arbitration**: humans set policy, rules execute it, signals inform it. Burning down an old edition and launching a new one becomes a data-backed choice.

## The recurring reader

The end of one book is the start of the next recommendation: series order, backlist by the same author, read-alikes grounded in the real catalog. Short audio samples, striking excerpts like a song's chorus, can carry discovery too, provided author and narrator rights are respected and samples never substitute for the human performance they promote. A reader who trusts the recommendation channel returns to it, and each return makes the aggregate signals better.

## Series recap

1. Discovery moved into the AI answer; being retrievable is the new shelf space.
2. Hybrid search: embeddings for meaning, BM25 for precision, filters for rights and stock.
3. Grounded RAG with validated structured outputs: never invent a book.
4. An MCP catalog tool, with minimum intent crossing the boundary.
5. Attribution and golden-set evals, so the work is measurable.
6. Product signals and the recurring reader.

None of this requires beating the big retail platforms. It complements them: a direct reader relationship, a machine-readable catalog, and recommendations grounded in facts. The code is at [github.com/narditech/ai-book-discovery-mvp](https://github.com/narditech/ai-book-discovery-mvp), synthetic data, runnable in one command. Comments welcome; like the last series, reader feedback will probably become code.
