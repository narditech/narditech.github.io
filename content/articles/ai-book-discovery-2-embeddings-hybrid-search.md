---
title: "ai-book-discovery, part 2: embeddings, keywords, and hybrid search"
slug: ai-book-discovery-2-embeddings-hybrid-search
date: 2026-12-23
summary: "Semantic search finds meaning; BM25 finds exact terms. A catalog needs both, plus filters that respect rights and stock."
series: ai-book-discovery
part: 2
repo: https://github.com/narditech/ai-book-discovery-mvp
---
# Embeddings, keywords, and hybrid search

"A light, funny book about grief" contains almost no searchable keywords. The reader is describing a feeling and a tone, not a title. Keyword search over synopses will miss the right book if the synopsis says "a warm, witty novel about loss" instead. That gap is what embeddings close.

An embedding turns text into a vector of numbers positioned by meaning. Embed the catalog (synopsis, themes, tone, audience, comparables) and embed the reader's intent, and nearest neighbors in vector space are books about similar things in a similar register, even with zero shared words. In the [MVP](https://github.com/narditech/ai-book-discovery-mvp), embeddings are simulated with TF-IDF/cosine so it runs anywhere with minimal dependencies; in production that slot is a vector index. The interface is the same either way, which is the point of the exercise.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#aha2)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#aha2)}
</style><svg viewBox="0 0 760 300" role="img" aria-label="Hybrid search: reader intent through embeddings and BM25, merged with rights and stock filters"><defs><marker id="aha2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="110" width="150" height="80" rx="10"/><text class="t" x="85" y="142">Reader intent</text><text class="s" x="85" y="162">feeling, tone</text><text class="s" x="85" y="179">not keywords</text><rect class="box" x="220" y="40" width="170" height="80" rx="10"/><text class="t" x="305" y="72">Embeddings</text><text class="s" x="305" y="92">meaning</text><text class="s" x="305" y="109">nearest neighbors</text><rect class="box" x="220" y="190" width="170" height="80" rx="10"/><text class="t" x="305" y="222">BM25</text><text class="s" x="305" y="242">exact terms</text><text class="s" x="305" y="259">titles, names</text><rect class="box" x="460" y="110" width="140" height="80" rx="10"/><text class="t" x="530" y="142">Hybrid merge</text><text class="s" x="530" y="162">+ filters: rights</text><text class="s" x="530" y="179">stock, format</text><rect class="box" x="640" y="110" width="110" height="80" rx="10"/><text class="t" x="695" y="142">Shortlist</text><text class="s" x="695" y="162">grounded</text><text class="s" x="695" y="179">candidates</text><path class="arr" d="M160 135 V85 H215"/><path class="arr" d="M160 165 V225 H215"/><path class="arr" d="M390 85 V135 H455"/><path class="arr" d="M390 225 V175 H455"/><path class="arr" d="M600 150 H635"/>
</svg><figcaption>Hybrid search: embeddings for meaning, BM25 for exact terms, filters for reality.</figcaption></figure>

## Why hybrid, not pure semantic

Pure vector search has failure modes a publisher cannot accept:

- Exact terms matter: an author's name, a series title, an ISBN. BM25, the classic keyword ranking formula, is still the best tool for those.
- Hard constraints are not preferences: language, territory rights, format, and stock must filter, not merely influence a score. Recommending a book the reader cannot legally buy in their territory is worse than recommending nothing.
- Business signals deserve a vote: a title trending this week, an edition about to go out of print, a format readers keep asking for.

So retrieval is hybrid: semantic similarity for meaning, BM25 for precision, structured filters for rights/format/stock, then reranking that blends relevance with trend and demand signals. Each stage is inspectable. When a recommendation is wrong, you can ask which stage produced it, which is more than you can say for a single opaque model call. The MVP implements part of this: TF-IDF similarity, filters for territory, format and stock, and reranking on trend and demand. BM25 and the language filter belong to the production design and are not in the code.

## Metadata is a strategic asset

Chunking and metadata decide retrieval quality before any model runs. A synopsis chunked with its themes, tone, audience, and comparables attached retrieves far better than raw text alone. This reframes an old publishing chore: metadata quality is no longer back-office hygiene, it is the difference between being recommended and being invisible. Enrichment pipelines that generate and validate that metadata, idempotently, so they can be rerun safely without duplication, are core product infrastructure.

In part 3: grounding, so the assistant can only recommend books that exist.
