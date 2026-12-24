---
title: "ai-book-discovery, part 5: attribution and evals"
slug: ai-book-discovery-5-attribution-evals
date: 2026-12-26
summary: "If AI discovery cannot be measured, it cannot be improved or defended in a budget meeting. Attribution links and golden-set evals fix that."
series: ai-book-discovery
part: 5
repo: https://github.com/narditech/ai-book-discovery-mvp
---
# Attribution and evals

Discovery work dies in budget meetings when nobody can say whether it converted. So the loop has to close: recommendation, click, purchase, feedback.

Attribution can be simple and honest. The assistant's link carries declared origin parameters, for example `utm_source=claude` or `chatgpt` with campaign `ai_discovery`. The landing page records the session; the purchase becomes an attributed conversion event. That distinguishes AI discovery from social, retail, or search traffic without invasive fingerprinting. In the [MVP](https://github.com/narditech/ai-book-discovery-mvp), attribution events live in SQLite and reservation is idempotent: a double tap or a network retry does not duplicate the order, the same guarantee a payments system owes its users.

## Evals: a golden set of reader questions

The other half is evaluation. Build a golden set of real reader questions ("a light, funny book about grief", "a first science-fiction novel for a teenager who loved X") and measure, on a schedule:

- How often assistants recommend your titles at all.
- Whether the recommended titles are real, in rights, and in stock (grounding failures should be zero).
- Whether internal search returns the same quality as the external answer.
- Conversion by source, so AI discovery is compared fairly with other channels.

The MVP covers the last item, conversion by source. The golden set is the design, not code that ships with it yet.

Evals turn GEO from a vibe into a metric with a trend line. They also catch regressions when metadata, models, or ranking rules change, the same role tests play in ordinary software, applied to a probabilistic surface.

## Feedback without profiling

Clicks, purchases, and abandonment become aggregate signals for reranking. The constraint from part 4 still holds: signals are aggregate, regional demand at most, never sensitive personal profiling. A system that needs to know why someone is grieving in order to sell them a book is a system that should not be built. Minimum intent plus aggregate feedback is enough to learn.

In part 6: the product signals this loop produces, and the recurring reader.
