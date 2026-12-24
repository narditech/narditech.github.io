---
title: "ai-book-discovery, part 4: an MCP tool for the catalog"
slug: ai-book-discovery-4-mcp-catalog-tool
date: 2026-12-25
summary: "MCP is the USB-C port for AI tools. A catalog MCP server lets assistants query real books instead of hallucinating them."
series: ai-book-discovery
part: 4
repo: https://github.com/narditech/ai-book-discovery-mvp
---
# An MCP tool for the catalog

The Model Context Protocol (MCP) is an open standard, created by Anthropic, for connecting AI models to tools and data in a uniform way. The usual analogy is USB-C for AI: an MCP server exposes tools, resources, and prompts; any compatible client can call them without a bespoke integration per assistant.

For a publisher, the interesting server is a catalog tool. Instead of hoping an assistant's training data contains your backlist accurately, you give it a way to ask:

```text
search_books(theme="grief", tone=["light", "funny"])
check_stock(book_id=...)
reserve_copy(book_id=..., key=...)
```

Those are the three MCP-style tools in the [MVP](https://github.com/narditech/ai-book-discovery-mvp). They are plain Python functions with the shape of MCP tools; the MVP does not run an actual MCP server. Behind `search_books` sits the retrieval from part 2 and the grounding from part 3. The assistant receives the catalog ID, title, score, the reasons behind the ranking and an attribution link. `check_stock` returns stock by region, and price and formats come from the GraphQL query. In production, the assistant should cite only what those calls returned. MCP does not eliminate hallucination by magic; it anchors the model to validated facts, and invented titles fail validation because they have no catalog ID.

## Minimum intent crosses the boundary

Notice what the tool call does not contain: why the reader wants a book about grief, what they searched before, what they watched last night. Sensitive context stays with the assistant, under the reader's consent. The publisher receives minimum intent, theme and tone, which is all retrieval needs. Data minimization is both the ethical choice and the one that makes the integration acceptable to every party.

## Where the web stack fits

When the reader clicks, they land on a book page. That page is a product surface: React components, TypeScript types, Next.js delivering a fast, accessible page with server rendering where price and stock must be fresh and static generation where they need not be. GraphQL is the contract, one query for book, formats, price, store stock, and reviews. A NestJS service, if present, organizes the backend behind that contract. Accessibility and performance are not cosmetic here; they decide whether the reader who was just recommended a book can actually buy it.

The pocket summary: Next.js delivers the experience, GraphQL is the contract, the backend organizes the service, MCP connects AI to the catalog.

In part 5: attribution and evals, proving whether any of this converts.
