---
title: "crypto-conversion-lab, part 1: letting an agent move money safely"
slug: crypto-conversion-lab-1-agent-moves-money
date: 2027-01-03
summary: "A small conversion-desk API built on one stance: the AI agent is an untrusted caller, so every business rule lives server-side."
series: crypto-conversion-lab
part: 1
repo: https://github.com/narditech/crypto-conversion-lab
---

## The forward-deployed problem

Forward Deployed Engineering is, at its core, embedding with a client and shipping the thing their business actually needs, inside their constraints. Lately that thing increasingly has an AI agent in the loop: the client wants an assistant that can check balances, request a conversion quote, and execute it. The demo is easy. The hard part is everything that happens when the agent is creative, confused, retried by a timeout, or talked into doing something it should not.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ahc1)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#ahc1)}
</style><svg viewBox="0 0 760 300" role="img" aria-label="Crypto conversion desk: untrusted AI agent, server-side guardrails, Decimal quotes and idempotent execution"><defs><marker id="ahc1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="110" width="150" height="80" rx="10"/><text class="t" x="85" y="142">AI agent</text><text class="s" x="85" y="162">untrusted caller</text><text class="s" x="85" y="179">may retry, err</text><rect class="box" x="220" y="110" width="170" height="80" rx="10"/><text class="t" x="305" y="142">Conversion API</text><text class="s" x="305" y="162">guardrails</text><text class="s" x="305" y="179">server-side rules</text><rect class="box" x="450" y="40" width="150" height="80" rx="10"/><text class="t" x="525" y="72">Quote</text><text class="s" x="525" y="92">Decimal, pending</text><text class="s" x="525" y="109">order, expiry</text><rect class="box" x="450" y="190" width="150" height="80" rx="10"/><text class="t" x="525" y="222">Execution</text><text class="s" x="525" y="242">idempotent</text><text class="s" x="525" y="259">ownership checks</text><rect class="box" x="640" y="110" width="110" height="80" rx="10"/><text class="t" x="695" y="142">Ledger</text><text class="s" x="695" y="162">balances</text><text class="s" x="695" y="179">exactly once</text><path class="arr" d="M160 150 H215"/><path class="arr" d="M390 135 V85 H445"/><path class="arr" d="M390 165 V225 H445"/><path class="arr" d="M600 85 V135 H635"/><path class="arr" d="M600 225 V175 H635"/>
</svg><figcaption>The agent is an untrusted caller: every business rule lives server-side.</figcaption></figure>

So I built `crypto-conversion-lab`, a small conversion-desk API, to study that problem in isolation. It converts between BTC, ETH, USDT, USD, and BRL at synthetic seeded prices — BTC at 97,000 USD, ETH at 3,400, BRL at 0.19, and so on. There is no real money, no market feed, and nothing here is investment advice. The prices are deliberately boring so the interesting part can be the guardrails.

The design stance is written at the top of `app.py`, and everything else follows from it:

```python
"""Design stance: the agent is an untrusted caller with good intentions and
unbounded creativity. Every business rule therefore lives server-side:
ownership, Decimal money math, idempotency, state machine, and
compare-and-swap execution. The agent can *ask*; only the desk decides."""
```

That sentence is the whole architecture. We do not prompt the agent to behave and then trust it. We give it tools — HTTP endpoints — that are safe to call wrong.

## What the desk exposes

The service is a single FastAPI application backed by SQLite. A client registers, logs in, creates wallets per asset, and deposits synthetic funds through a demo faucet. To convert, the client (or their agent) requests a quote between two of their wallets, then executes or cancels the resulting order. Desk operators, who hold a separate key, get two adjustment endpoints for shifting prices and fees globally, and anyone can read the current synthetic prices.

That surface is small on purpose. Each endpoint is a place where an agent can go wrong, so each one has to answer the same question: what is the worst plausible call, and what does the server do about it?

## Guardrails, not instructions

Consider ownership. An agent holding client B's token might ask for client A's order — because the user told it to, because it hallucinated an ID, or because IDs are sequential and easy to guess. The server never fetches by ID alone; it always scopes by owner:

```python
def owned_wallet(conn, user_id, wallet_id):
    """Ownership check that leaks nothing: foreign == nonexistent == 404."""
    row = conn.execute(
        "SELECT * FROM wallets WHERE id=? AND user_id=?", (wallet_id, user_id)
    ).fetchone()
    if row is None:
        raise HTTPException(404, "wallet not found")
    return row
```

Note the choice of 404 over 403. A 403 confirms the resource exists and belongs to someone else; that is an oracle an agent (or an attacker driving one) can enumerate. A 404 says nothing. The same pattern guards orders.

The same thinking applies everywhere. Login returns the identical `401 invalid credentials` for an unknown email and a wrong password, so the endpoint cannot be used to probe which accounts exist. An order can only move `pending -> executed | cancelled | expired`; there is no endpoint that lets a caller simply declare an order executed, because execution is the thing that moves balances. A wallet with pending orders cannot be closed — that returns 409 — because closing it would strand a conversion halfway.

None of these rules live in a system prompt. They live in SQL `WHERE` clauses and status checks, where creativity cannot reach them.

## Why this matters for deployed work

When you embed with a client, you rarely get to redesign their risk model. You get their existing rules — who may see what, when money may move, what must be auditable — and you have to make an agent useful inside them. The temptation is to put the rules in the agent's instructions and spend your time tuning prompts. The alternative, which this lab explores, is to treat the agent like any other untrusted API client: authenticated, authorized per resource, constrained by a state machine, and safe to retry.

That framing also changes what "done" means. It is not enough that the happy path works in a demo. You need evidence that the unhappy paths fail closed: that a foreign order is invisible, that a double execution moves money once, that a race between cancel and execute has exactly one winner. Later parts of this series cover how the money math, the pricing offsets, and an eval suite provide that evidence.

## What is in the series

Part 2 covers the money itself: why amounts are `Decimal` end to end, why a quote is really a pending order with a locked rate and an expiry, and how idempotency keys make retries safe. Part 3 covers lazy global price and fee offsets — adjusting the whole book in O(1) without rewriting issued quotes. Part 4 closes with the guardrail eval suite: eight scenarios that tempt an agent across a business rule and pass only if the rule held server-side.

Next: part 2, Decimal quotes and idempotency.
