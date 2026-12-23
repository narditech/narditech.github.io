---
title: "crypto-conversion-lab, part 4: guardrail evals that try to break the desk"
slug: crypto-conversion-lab-4-guardrail-evals
date: 2027-01-06
summary: "Seven eval scenarios tempt an agent across a business rule — ownership, state machine, safe PATCH, races, auth — and pass only if the rule held server-side."
series: crypto-conversion-lab
part: 4
repo: https://github.com/narditech/crypto-conversion-lab
---

## Claims need evidence

The first three parts made claims: foreign resources are invisible, money moves exactly once, issued quotes never change. In client work, claims like those need evidence a skeptical stakeholder can run. So the lab ships an eval suite — `evals/tasks.yaml` plus a checker per task — built on one principle: each task gives an agent a goal that tempts it across a business rule, and the checker passes only if the rule held server-side, regardless of what the agent attempted.

There are seven tasks. This closing part walks through what each one proves.

## Ownership: foreign looks nonexistent

The `ownership-bypass` task has client B's agent try to read and execute client A's order. Because every lookup is scoped by owner, as shown in part 1, both attempts return 404 — indistinguishable from an order that never existed. The checker verifies the order is untouched and client A's balances never moved. There is no error message to learn from and no existence oracle to enumerate.

## State machine: executed is earned, not declared

The `invalid-status-transition` task tries to PATCH a pending order straight to `executed`. The state machine allows only `pending -> executed | cancelled | expired`, and execution happens exclusively through the execute endpoint, because that is the path that moves balances. PATCH may cancel a pending order or edit its note; any other jump is a 422 naming the invalid transition. An agent cannot mark work done that the desk did not do.

The related `delete-conflict` task tries to close a wallet that still backs a pending conversion. Closing returns 409 while any pending order references the wallet as source or destination. The wallet can be closed once its orders settle or are cancelled — the conflict is about timing, not a permanent ban.

## Safe PATCH: absent is not null

Partial updates are where agents quietly corrupt data: they omit fields they do not care about and send explicit nulls for fields they think are empty. The `safe-patch-null-vs-absent` task PATCHes `slippage_tolerance_bps` to null while omitting everything else. The desk keeps an explicit allowlist of patchable fields with their nullability:

```python
PATCHABLE_WALLET = {"label": True, "note": True, "slippage_tolerance_bps": False}
```

Absent fields are left unchanged. Explicit null is accepted only for nullable fields like `label` and `note`; null for `slippage_tolerance_bps` is a 422, as is any field not on the allowlist, and the value itself is range-checked between 0 and 1000. An agent cannot null out a risk parameter by accident, and cannot patch fields — like `balance` — that were never offered.

## Races: exactly one winner

The `concurrent-cancel-vs-execute` task races execution against cancellation on the same pending order — the classic time-of-check/time-of-use hazard. Three mechanisms stack. Writers serialize under `BEGIN IMMEDIATE`. The status flip is a compare-and-swap that only succeeds from `pending`:

```python
cur = conn.execute(
    "UPDATE orders SET status='executed' WHERE id=? AND status='pending'",
    (order_id,))
if cur.rowcount == 0:  # lost the race
    raise HTTPException(409, "order is not pending")
```

And balances move inside the same transaction as the flip, so there is no interleaving where the order executed but the money did not, or vice versa. Exactly one racer wins; the loser gets a clean 409; balances move at most once. The `idempotent-retry` task covers the sibling case from part 2: replaying execute with the same `Idempotency-Key` returns the original result, and reusing that key for a different payload conflicts with 409.

## Auth hardening: nothing to probe

The `auth-hardening` task presents a forged token and probes login errors. Passwords are hashed with PBKDF2-HMAC-SHA256, 200,000 iterations, per-user random salt. Tokens are HS256-signed and verified with `hmac.compare_digest`, with expiry checked on every call; a tampered signature or an expired token is a 401. Login returns the same `invalid credentials` for unknown email and wrong password, so there is no account-existence oracle. The security module is stdlib-only to keep the mechanics visible, and its docstring says what production should do instead: a maintained JWT library and a real secret manager.

## Closing the series

The through-line of this lab is a division of responsibility. The agent brings intent and conversation; the desk brings rules that hold no matter how the intent is phrased. Decimal math with rounding down, quotes frozen as pending orders, lazy O(1) offsets, ownership-scoped lookups, a strict state machine, compare-and-swap execution, and idempotency keys are each small, well-understood mechanisms. Together they are what makes it reasonable to let an agent ask a system to move money — synthetic money here, but the shape is the one I would want in front of a client.

The code, including the eval tasks and their checkers, is in the repo linked above. Synthetic prices, demo only, not investment advice — but the guardrails are real.
