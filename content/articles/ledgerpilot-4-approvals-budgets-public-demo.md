---
title: "ledgerpilot, part 4: approvals, budgets and a demo open to strangers"
slug: ledgerpilot-4-approvals-budgets-public-demo
date: 2026-12-31
summary: "What happens after someone clicks approve, how model spending is capped, and a demo feature that passed its tests and still failed for every visitor."
series: ledgerpilot
part: 4
repo: https://github.com/narditech/ledgerpilot
---

## Approval is a new request

In part 1, a write became a proposal and the run ended. The approval arrives later as a separate request, maybe minutes later, maybe twice. By then the books may have changed. So approving is not "run the thing the model said". It is a new operation with its own checks.

In [LedgerPilot](https://github.com/narditech/ledgerpilot) that is `decideAction` in `src/server/repo.ts`. It opens a transaction, locks the account's row, and only then reads the proposal:

```typescript
await lockAccount(query, userId);
const rows = await query<{ id: string; tool: string; args: unknown; status: string }>(
  "select id, tool, args, status from proposed_actions where id = $1 and user_id = $2",
  [actionId, userId],
);
const action = rows[0];
if (!action) return { ok: false, error: "That proposal was not found." };
if (action.status !== "pending") return { ok: false, error: "That proposal was already reviewed." };
```

The lock comes first on purpose. Two clicks at the same moment would otherwise both see `pending`. With the lock, the second one waits, reads `approved` and stops. Note also the `user_id` in the query: a proposal id from another account is simply not found.

## A proposal can go stale

A reconciliation proposal says "this payment settles that invoice". Between the proposal and the click, the invoice may have been paid by another match. An earlier version trusted the proposal, and one payment could settle two invoices. Now `applyReconciliation` checks again at the moment of writing: the payment is not already used, the invoice is still open, and the amounts are equal. Anything else is skipped and reported.

The general rule: check when you propose, so the person sees something sensible, and check again when you write, because that is the one that protects the books.

## Spending someone else's model budget

Anyone can sign up, and each question can cost me money. So there are limits, and each kind answers a different worry. A daily number of runs per plan keeps one account from using everything. A limit per minute, by user and by address, slows down scripts. A daily token budget, per account and for everyone together, puts a ceiling on the bill.

All of them are rows in Postgres. A counter in the memory of one server is easy to write, and it stops being a limit the day a second server starts.

What happens at the limit is part of the design too. When an account runs out, the copilot answers with the deterministic planner and says so on the screen. When the shared budget runs out, it says the assistant is taking a break until tomorrow. Nobody gets a blank page or a surprise on the invoice.

The general lesson is about when to count. Two questions sent at the same moment can both see money left and both spend it, so the budget has to be reserved before the call, inside a transaction. The real cost is only known after the answer. A serious budget does both: reserve an estimate first, then correct it with what was used.

## The feature that worked for me and nobody else

The preview has a panel that sends one WhatsApp or SMS reminder to the visitor's own phone, through Twilio. It follows the same rule as the copilot: the exact text is on the screen, and nothing goes out until the person approves it.

It had tests, they passed, and the messages arrived on my phone. But a visitor without an account got a 404. The route was missing from the list of public paths, so the sign-in middleware stopped the request before it reached any code I had tested. My successful checks had not taken the path a stranger takes.

The fix was one line in that list. The lesson was the test that came with it: it asks whether every address the public page calls is open to someone with no account, and whether the private ones are still closed.

Opening a route that sends messages also changes who can abuse it. So the server now builds the reminder text itself and refuses any other. Otherwise the demo would send a stranger's words from my number. The limit of one message per visitor is claimed before the request leaves for Twilio, because two clicks at once would both pass a check made earlier. If the send fails, the claim is given back.

## What is still missing

This is a demo, and some of its limits are simpler than a paid product would need.

Stripe runs in test mode only. The sample company, its invoices and its customers are invented. Nothing here is accounting advice, and I would not point it at real books without an audit trail of approvals that a user cannot edit.

## Closing the series

The pattern across the four parts is the same one. Let the model propose, and let code decide what runs, for whom, at what cost, and with whose consent. The model can get better or worse next month. Those four answers should not change with it.

The code is in the [repository](https://github.com/narditech/ledgerpilot), and the [preview](https://ledgerpilot.apps.grok.bot/preview) is open.
