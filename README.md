# Nardi Tech — narditech.com

Next.js (App Router, TypeScript) static export, deployed to GitHub Pages by
`.github/workflows/deploy.yml` on every push to `main`.

The site is a knowledge source: long-form technical article series with the
reference implementations they describe. To publish a new article, add one
markdown file to `content/articles/` (frontmatter: title, slug, date, summary,
series, part, repo) and push — the build generates the page, series navigation,
sitemap entry and RSS item. Research notes live in `content/research/` and
publish under `/research/` with the same frontmatter.

Binary assets (CV PDFs, AI Engineer guide PDF) live at the legacy `cv/` and
`ai-engineer/` paths and are copied into `public/` by the workflow before build.

NestJS/GraphQL are intentionally deferred until there is a concrete backend
need (live demo, client area, or public API as portfolio proof).
