---
title: "pix-django-lab, part 5: a front-end that shows the mechanism"
slug: pix-django-lab-5-react-front-end-shows-mechanism
date: 2026-12-23
summary: "Bank, Alice, Bob and Log screens in React + TypeScript — one idempotency key per intention, and replays made visible."
series: pix-django-lab
part: 5
repo: https://github.com/narditech/pix-django-lab
---

# A front-end that shows the mechanism

Most payment front-ends hide the interesting part. You click "Pay", a spinner spins, a checkmark appears, and everything this series has discussed — keys, replays, outbox events — happens invisibly. This lab's React + TypeScript front-end does the opposite: it is built to *show* the mechanism, because a guarantee you can watch working is easier to trust, and far easier to debug.

## Four screens, four points of view

**Bank** is the system of record made visible: every account, every balance, the total in the system — a number that never changes, because a transfer only moves money — and the recent payments. **Alice** and **Bob** are the two customers, each with their own live balance and payment form: Alice pays Bob, Bob pays Alice. **Log / Outbox** is the asynchronous half made observable: every outbox event with its state, pending or published, its attempt count and its payload, plus a button to drain pending events on demand. Balances poll every two seconds, so each side's view catches up in front of you.

Separate Alice and Bob screens force the question every payments UI must answer: what does each side know, and when? Alice sees `COMMITTED` while Bob's screen still shows the old balance until the next poll — a small, honest eventual-consistency gap you can watch, not just read about.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .accent{fill:none;stroke:var(--copper);stroke-width:1.6}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ah)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#ah)}
</style><svg viewBox="0 0 760 300" role="img" aria-label="Four screens: Bank ledger, Alice composing with a visible idempotency key, Bob receiving, Log streaming outbox events"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="60" width="160" height="80" rx="10"/><text class="t" x="90" y="92">Alice</text><text class="s" x="90" y="114">visible Idempotency-Key</text>
<rect class="box" x="10" y="175" width="160" height="80" rx="10"/><text class="t" x="90" y="207">Bob</text><text class="s" x="90" y="229">balance polls every 2s</text>
<rect class="box" x="300" y="115" width="170" height="80" rx="10"/><text class="t" x="385" y="147">Django + DRF API</text><text class="s" x="385" y="169">one atomic transaction</text>
<rect class="box" x="590" y="60" width="160" height="80" rx="10"/><text class="t" x="670" y="92">Bank</text><text class="s" x="670" y="114">balances · total conserved</text>
<rect class="box" x="590" y="175" width="160" height="80" rx="10"/><text class="t" x="670" y="207">Log / Outbox</text><text class="s" x="670" y="229">pending → published</text>
<path class="arr" d="M170 100 C230 115 250 135 295 145"/><text class="lbl" x="230" y="100">Send Pix / retry</text>
<path class="arr" d="M470 140 C530 120 550 105 585 100"/>
<path class="dash" d="M470 170 C530 190 550 205 585 215"/><text class="s" x="525" y="205">outbox event</text>
<text class="s" x="380" y="282">Synchronous payment, asynchronous event — both visible on screen</text>
</svg><figcaption>Four screens, one mechanism: the key, the commit, the replay and the event, all on display.</figcaption></figure>

## One key per intention

The front-end's most important line is not visual. When Alice opens the payment form, it creates an idempotency key and holds it in state, printed on screen with its intention number:

```tsx
const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
```

That key is sent as the `Idempotency-Key` header on submit — and on every retry of that same intention. It is regenerated only when the intention changes, by an explicit "New payment intention" button. Generating the key per *click* would defeat the entire design, turning each retry into a brand-new payment the backend cannot recognize. Generating it per intention is what makes the retry safe, and showing it on screen lets you verify it stays stable across retries and changes for a new payment.

The demo flow is built around that visibility. Send R$ 12.34 and the banner reads `COMMITTED`, with the `payment_id`. The submit button becomes "Send again — same key (retry)": press it and the banner flips to `IDEMPOTENT-REPLAYED: true` — same `payment_id`, balances unchanged. Two POSTs, one movement. Change the amount while keeping the key and the API refuses with `422`, shown as an error banner: the key was already spent on a different payload. A double-click guard in the form prevents firing twice from one screen, but that is ergonomics — the guarantee underneath is the backend's unique constraint from part 2, which the eight-thread concurrency test exercises directly.

Amounts travel as strings and are summed in integer cents, never as JavaScript numbers — `0.1 + 0.2` has no place near money, in the browser any more than in Django. TypeScript types mirror the API contract, including the replay flag, so a contract change breaks the build instead of breaking Alice's afternoon.

## Why visibility is a feature

Customers should see calm, simple states; nobody's grandmother needs an idempotency key on screen. Engineers, support and auditors need the opposite: the key, the replay marker, the outbox event, the moment Bob's side learned of the payment. Building the UI around that visibility turned debugging from log archaeology into looking at the screen — the same instinct behind good admin tooling in real systems. Show the mechanism to the people who operate it.

*Next, and last: honest limits — what this lab is not, and the road from simulation to a real Pix integration.*
