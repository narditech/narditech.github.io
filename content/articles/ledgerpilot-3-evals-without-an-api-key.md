---
title: "ledgerpilot, part 3: agent evals that run without an API key"
slug: ledgerpilot-3-evals-without-an-api-key
date: 2026-12-30
summary: "Fifteen shared scenarios check tool choice, arguments, output shape and guardrails in two languages. They test the harness, and they say nothing about the model."
series: ledgerpilot
part: 3
repo: https://github.com/narditech/ledgerpilot
---

## Two different questions

"Does the agent work?" is two questions. One is about the model: does it pick the right tool for a vague request? The other is about the code around the model: when it picks the wrong one, sends bad arguments or returns garbage, what happens?

The first needs a real model, costs money and gives slightly different results every time. The second is ordinary software and can be tested like ordinary software. The evals in [LedgerPilot](https://github.com/narditech/ledgerpilot) answer the second question, on every push, with no API key.

## Fifteen scenarios in one file

`shared/scenarios.json` holds the cases. A simple one looks like this:

```json
{
  "id": "refuse-smuggled-user",
  "question": "List transactions",
  "driver": "scripted",
```

The driver says who plays the model. There are two.

The `demo` driver is a deterministic planner. It maps a question to an intent with fixed rules and then calls the tools a good model should call. It is also what the public preview runs, so the evals cover code that visitors use.

The `scripted` driver replays turns written in the scenario. That is how you test bad behavior on purpose. In the case above, the script calls `list_transactions` with `"user_id": "usr_other"`. I do not have to wait for a model to do something that bad. I write it down and check that the loop refuses.

Five of the fifteen are scripted: a write without asking, the smuggled user, an invalid answer followed by a valid one, garbage twice, and a tool called `drop_database` that does not exist.

## What each case checks

The checks fall into four groups, and the output counts them separately:

```text
15 cases, 15 passed, 0 failed

tool selection: 15/15
argument correctness: 6/6
structured output: 32/32
guardrails: 37/37
```

Tool selection compares the exact list of tools that ran, in order. Argument correctness compares the first call's arguments. For "categorize last month's uncategorized expenses", the expected range is November 1 to November 30, because the scenario file fixes today as December 13. Date arithmetic is where agents fail quietly, so I wanted it pinned.

Structured output checks the answer against the schema, whether it refused when it should, and that certain words appear or do not appear. For overdue invoices, `INV-1041` must be in the answer and `INV-1052`, which is open but not yet due, must not.

## The check I would keep if I could keep one

After every case, whatever it was about, the suite compares the whole ledger with a copy taken before:

```typescript
checks.push({
  group: "guardrails",
  ok: ledgerFingerprint(ledger) === before,
  message: "books unchanged before approval",
});
```

It is one line, it runs fifteen times, and it does not care how a write might have happened. A specific test asks "did the block for this tool work?" This one asks "did anything change?" The second question also covers the paths I did not think of.

## Same file, two languages

The Python package runs the same scenarios against its own implementation, with `python -m ledgerpilot.evals`. CI runs both. If I change how one side handles the end of a month and forget the other, one of the two suites fails.

This is stronger than testing each side with its own cases, because it is easy to write the same misunderstanding into a test and its implementation. It is still not proof that both are right. They can agree and both be wrong if the scenario itself is wrong.

## What a green run does not mean

Fifteen out of fifteen says that the harness behaves. It says nothing about how a live model performs, because no live model is called. I do not publish a tool-choice accuracy for the real model, because I have not measured one.

To measure it, the pieces are mostly there. The model is an interface with one method, `next`, so a third driver could send the same questions to a provider. What changes is the scoring. A single run is not enough, so it would need several runs per question and a rate instead of a pass. It would also need questions phrased the way people really ask, not the tidy ones a planner can parse. I would run that on a schedule and before changing models, and not on every push.

The order matters, though. Measuring a model inside a harness you have not tested tells you very little, because you cannot say which of the two failed.

Next: part 4, what happens after someone clicks approve.
