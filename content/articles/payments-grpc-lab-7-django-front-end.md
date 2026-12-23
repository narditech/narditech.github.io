---
title: "payments-grpc-lab, part 7: a Django front-end, and why idempotency is not a framework feature"
slug: payments-grpc-lab-7-django-front-end
date: 2026-12-23
summary: "The same exactly-once guarantee, now visible: a Django + HTMX demo with five screens consuming the lab's public API."
series: payments-grpc-lab
part: 7
repo: https://github.com/narditech/payments-grpc-lab
---

# A Django front-end, and why idempotency is not a framework feature

Part 6 closed this series by naming the lab's limits. Then I did the most useful thing a lab can ask for: I made it visible. [payments-django-demo](https://github.com/narditech/payments-django-demo) is a separate, public repository — Django 5.2 templates with HTMX, no SPA — that consumes the [payments-grpc-lab](https://github.com/narditech/payments-grpc-lab) public API exactly as any client would. The lab did not change at all. That is the point of this chapter.

<figure class="dgm"><style>.dgm svg{width:100%;height:auto;display:block}.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ah7)}</style><svg viewBox="0 0 760 280" role="img" aria-label="Browser screens to Django demo to payments API to gRPC ledger"><defs><marker id="ah7" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="90" width="150" height="90" rx="10"/><text class="t" x="85" y="122">Browser</text><text class="s" x="85" y="142">Bank · Alice · Bob</text><text class="s" x="85" y="160">Log · Tests</text>
<rect class="box" x="215" y="90" width="150" height="90" rx="10"/><text class="t" x="290" y="122">Django demo</text><text class="s" x="290" y="142">templates + HTMX</text><text class="s" x="290" y="160">no SPA, no build step</text>
<rect class="box" x="420" y="90" width="150" height="90" rx="10"/><text class="t" x="495" y="122">payments API</text><text class="s" x="495" y="142">FastAPI edge</text><text class="s" x="495" y="160">Idempotency-Key</text>
<rect class="box" x="615" y="90" width="135" height="90" rx="10"/><text class="t" x="682" y="122">ledger</text><text class="s" x="682" y="142">gRPC service</text><text class="s" x="682" y="160">atomic transfers</text>
<path class="arr" d="M160 135 H210"/><text class="lbl" x="185" y="122">HTMX</text>
<path class="arr" d="M365 135 H415"/><text class="lbl" x="390" y="122">HTTP</text>
<path class="arr" d="M570 135 H610"/><text class="lbl" x="590" y="122">gRPC</text>
<text class="s" x="380" y="225">The key is born in the browser, once per payment intention</text>
<text class="s" x="380" y="248">Swap the front-end framework and the guarantee does not move</text>
</svg><figcaption>Five screens in the browser, Django in the middle, the unchanged lab behind it.</figcaption></figure>

## Five screens, one story

The demo has five screens, meant to be opened side by side. **Bank** shows every account and the total in the system — a number that never changes, because double-entry only moves money, it never creates or destroys it. **Alice** and **Bob** each show a live balance, refreshed every two seconds by HTMX polling, and a payment form. **Ops/Log** is a timestamped timeline narrating everything behind the scenes: account created, payment sent with its key, `COMMITTED`, replay detected, key reuse refused. **Tests** shows the 13 failure scenarios from part 1 as cards and can run the real suite, lighting each card green or red.

The detail that makes it a teaching tool rather than a form: the `Idempotency-Key` is generated in the browser with `crypto.randomUUID()`, once per payment intention, and printed on screen. Send the payment, then click "send again — same key". The response comes back marked `Idempotent-Replayed: true`, with the identical `payment_id`, and Bob's balance rises exactly once. Change the amount while keeping the key and the API refuses with 422: same key, different body is misuse, not a retry. You watch the protocol work, instead of reading about it.

## The guarantee lives in the protocol

Nothing in that scene is a FastAPI feature, and nothing is a Django feature either. The key is born on the client — PowerShell, JavaScript, C#, it does not matter. It travels as an HTTP header, a convention the market standardized. The claim in Redis, the replayed response, the ledger refusing a second write for the same `transfer_id`: that is design, implementable in any stack. Swapping the edge from FastAPI to Django, or adding this Django front in front of it, changed the ergonomics and changed nothing about correctness. When idempotency is anchored in the protocol and in the atomic write that moves the money, frameworks become replaceable. That is exactly where you want them.

## Why Django fits here

Django is batteries-included in the best sense: routing, templates, forms, CSRF protection and a mature ORM and admin arrive together, maintained as one coherent whole. For a server-rendered demo — and for a large class of real internal tools — templates plus HTMX deliver live-feeling pages with a fraction of an SPA's weight: no Node toolchain, no build step, no client-side state to keep in sync with the server's truth. The balance on screen is always the ledger's answer, fetched fresh. And the whole system stays Python end to end, from browser-facing views to the gRPC ledger, which keeps the mental model small.

## Honest limits, again

It is a demo. It runs on Django's development server, polls instead of pushing over websockets, keeps its log timeline in memory, and has no authentication — Alice and Bob are whoever opens the tab. None of that would survive contact with production, and the README says so. What it proves is narrower and, for a lab, more valuable: the exactly-once story survives being made visual, and a second framework can stand in front of the system without the guarantee even noticing.

*The code is public: [github.com/narditech/payments-django-demo](https://github.com/narditech/payments-django-demo), consuming [github.com/narditech/payments-grpc-lab](https://github.com/narditech/payments-grpc-lab).*
