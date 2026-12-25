---
title: "ledgerpilot, part 1: a finance copilot that reads freely and asks before it writes"
slug: ledgerpilot-1-reads-freely-asks-before-writing
date: 2026-12-28
summary: "The agent loop behind a small bookkeeping app: read tools run, write tools become proposals, and every step lands in a trace."
series: ledgerpilot
part: 1
repo: https://github.com/narditech/ledgerpilot
---

## The useful copilot is the dangerous one

A finance assistant that only answers questions is a search box with better manners. The useful one also does the boring part: it categorizes last month's expenses and matches bank lines to invoices. Those are writes, and a language model is a strange thing to give write access to. It can misread the question, follow an instruction hidden in a transaction description, or be confidently wrong about which invoice a payment settles.

[LedgerPilot](https://github.com/narditech/ledgerpilot) is a small bookkeeping app I built around that tension. It is a Next.js application with Clerk sign-in, Postgres, Stripe in test mode, and a copilot that calls tools through the Model Context Protocol (MCP). You can try it without an account at [ledgerpilot.apps.grok.bot/preview](https://ledgerpilot.apps.grok.bot/preview). The books there are fictional, and the preview never calls a paid model.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ahlp1)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#ahlp1)}
</style><svg viewBox="0 0 760 300" role="img" aria-label="LedgerPilot agent loop: reads run through MCP, writes become proposals a person approves"><defs><marker id="ahlp1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="110" width="130" height="80" rx="10"/><text class="t" x="75" y="140">Question</text><text class="s" x="75" y="160">signed-in user</text><rect class="box" x="190" y="110" width="160" height="80" rx="10"/><text class="t" x="270" y="140">Agent loop</text><text class="s" x="270" y="160">validate, trace</text><text class="s" x="270" y="177">stops on its own</text><rect class="box" x="420" y="20" width="160" height="80" rx="10"/><text class="t" x="500" y="50">Read tools</text><text class="s" x="500" y="70">MCP server</text><text class="s" x="500" y="87">scoped to the user</text><rect class="box" x="420" y="200" width="160" height="80" rx="10"/><text class="t" x="500" y="230">Proposal</text><text class="s" x="500" y="250">stored, not run</text><text class="s" x="500" y="267">waits for a person</text><rect class="box" x="630" y="110" width="120" height="80" rx="10"/><text class="t" x="690" y="140">Books</text><text class="s" x="690" y="160">Postgres</text><path class="arr" d="M140 150 H185"/><path class="arr" d="M350 135 V60 H415"/><path class="arr" d="M350 165 V240 H415"/><path class="arr" d="M580 60 H690 V105"/><path class="dash" d="M580 240 H690 V195"/><text class="lbl" x="668" y="262">only after approval</text>
</svg><figcaption>Reads run right away. A write becomes a proposal, and the books change only after a person approves it.</figcaption></figure>

## One loop, three outcomes

The loop lives in `src/domain/agent.ts`. On each turn the model returns one of three things: a refusal, a tool call, or a final answer. The loop decides what happens next, never the model. It also stops after a fixed number of turns.

For a tool call, the checks run in a fixed order. First, does the call try to pick whose books to read? Then, does the tool exist? Then, do the arguments match the tool's schema? Only after that does the loop ask the question that matters most:

```typescript
if (tool.write) {
  const proposal: ProposedAction = {
    tool: decision.name as ProposedAction["tool"],
    summary: `Awaiting approval to run ${decision.name.replaceAll("_", " ")}`,
    args,
  };
  proposals.push(proposal);
  push({ kind: "guardrail", name: "write_blocked", payload: proposal });
```

A write tool is never executed here. The call turns into a proposal, the model is told `approval_required`, and the loop goes on. The system prompt also asks the model not to call those tools, but the prompt is a courtesy. The `if` is the rule.

The flag comes from the tool contract, where each of the nine tools declares `"write": true` or `"write": false`. Seven are reads and two are writes: `categorize_transactions` and `apply_reconciliation`. Adding a tenth tool means answering that question in the contract.

## Whose books?

Multi-tenant bugs in agents have a particular shape. The tool takes a `user_id`, the model fills it in, and one day someone persuades the model to fill in another one.

So no tool in the contract takes a user id. The server knows who is signed in and passes that id itself, and every query filters on it. If the model sends one anyway, the loop refuses the whole question:

```typescript
const FORBIDDEN = new Set(["user_id", "userid", "owner_id", "ownerid", "tenant_id", "tenantid"]);
```

The schema check would reject the extra key too, because the contract sets `additionalProperties` to `false`. I kept the explicit check because the two mean different things. A misspelled argument is a mistake the model can correct on the next turn. An attempt to choose the tenant ends the run.

## The answer has a schema too

The final answer must match `shared/answer-schema.json`: text, highlights, proposed actions, and whether the question was refused. If it does not, the loop sends the error back once. If the second attempt is also invalid, the user gets a refusal instead of half-parsed text.

Proposed actions inside the final answer go through the same tool and argument checks as a direct call. Otherwise the model would have a side door: put a malformed write in the answer instead of calling the tool.

## The trace is part of the product

Every step is recorded: the call, the arguments, the result, the guardrail that fired, the retry. The app shows the trace next to the answer, and for signed-in users it is stored with the run. When the copilot says four invoices are overdue, you can see the exact call and the rows it returned.

A wrong answer with a trace is a bug report. A wrong answer without one is an argument.

## What this does not solve

The question goes through a first screen of regular expressions, in `src/domain/screen.ts`. It catches "ignore your instructions" and requests about another user, and it is easy to get around with a different wording. It saves a model call on obvious cases. It is not the defense. The defense is that a fooled model still cannot name another tenant and still cannot write.

A person can also approve a bad proposal. The loop makes sure somebody is asked. It cannot make sure they read it.

Next: part 2, one tool contract served by two MCP servers in two languages.
