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

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#aha1)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#aha1)}
</style><svg viewBox="0 0 760 300" role="img" aria-label="Book discovery moved to the AI answer: reader asks, assistant answers from a retrieved catalog"><defs><marker id="aha1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="110" width="160" height="80" rx="10"/><text class="t" x="90" y="142">Reader</text><text class="s" x="90" y="162">“what should</text><text class="s" x="90" y="179">I read next?”</text><rect class="box" x="230" y="110" width="160" height="80" rx="10"/><text class="t" x="310" y="142">AI assistant</text><text class="s" x="310" y="162">short answer</text><text class="s" x="310" y="179">2–3 titles</text><rect class="box" x="450" y="110" width="140" height="80" rx="10"/><text class="t" x="520" y="142">Catalog</text><text class="s" x="520" y="162">retrieved, cited</text><text class="s" x="520" y="179">in stock</text><rect class="box" x="630" y="110" width="120" height="80" rx="10"/><text class="t" x="690" y="142">Book</text><text class="s" x="690" y="162">mentioned</text><text class="s" x="690" y="179">or invisible</text><path class="arr" d="M170 150 H225"/><path class="arr" d="M390 150 H445"/><path class="arr" d="M590 150 H625"/><text class="s" x="380" y="240">Discovery moved from the shelf and the search page to the answer</text>
</svg><figcaption>The bottleneck moved to the answer: be retrieved and cited, or not exist for that reader.</figcaption></figure>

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
