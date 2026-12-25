---
title: "markets-trade-verify, part 1: two records of one trade"
slug: markets-trade-verify-1-two-records-one-trade
date: 2027-01-23
summary: "A trade exists twice: in your books and in the counterparty's. A .NET lab that compares the two and explains every difference."
series: markets-trade-verify
part: 1
repo: https://github.com/narditech/markets-trade-verify
---

## Before anyone settles

When a desk trades with a counterparty, each side writes down what it thinks happened. Later, one side sends the other a confirmation. If the two agree, the trade can settle. If they do not, someone has to find out why, and finding out before the settlement date is much cheaper than after.

[markets-trade-verify](https://github.com/narditech/markets-trade-verify) is a lab about that comparison, written in C# on .NET 8 with SQL Server and a small React blotter. It books FX spot, FX forwards, bonds, vanilla options and interest-rate swaps, receives confirmations, and compares them. The counterparties and instruments are invented. It has never been used by a trading desk.

It is a neighbor of [trade-recon](/articles/trade-recon-1-the-business-problem/), with a different question. There, the two sides may not share a reference, so most of the work is deciding which records belong together. Here the confirmation names the desk's trade reference, so the pairing is given. The work is in the verdict, in the life of the trade after it, and in what happens when requests arrive at the same time.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ahmt1)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#ahmt1)}
</style><svg viewBox="0 0 760 300" role="img" aria-label="Trade verification: a booking and a counterparty confirmation meet in a pure matcher that yields matched, break or pending"><defs><marker id="ahmt1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="30" width="160" height="80" rx="10"/><text class="t" x="90" y="60">Booking</text><text class="s" x="90" y="80">desk record</text><text class="s" x="90" y="97">trade reference</text><rect class="box" x="10" y="190" width="160" height="80" rx="10"/><text class="t" x="90" y="220">Confirmation</text><text class="s" x="90" y="240">counterparty record</text><text class="s" x="90" y="257">same reference</text><rect class="box" x="270" y="110" width="170" height="80" rx="10"/><text class="t" x="355" y="140">TradeMatcher</text><text class="s" x="355" y="160">10 fields</text><text class="s" x="355" y="177">explicit tolerances</text><rect class="box" x="560" y="20" width="180" height="70" rx="10"/><text class="t" x="650" y="50">Matched</text><text class="s" x="650" y="70">can be settled</text><rect class="box" x="560" y="115" width="180" height="70" rx="10"/><text class="t" x="650" y="145">Break</text><text class="s" x="650" y="165">one item per field</text><rect class="box" x="560" y="210" width="180" height="70" rx="10"/><text class="t" x="650" y="240">Pending</text><text class="s" x="650" y="260">no confirmation yet</text><path class="arr" d="M170 70 H355 V105"/><path class="arr" d="M170 230 H355 V195"/><path class="arr" d="M440 135 H500 V55 H555"/><path class="arr" d="M440 150 H555"/><path class="arr" d="M440 165 H500 V245 H555"/>
</svg><figcaption>Two records of the same trade go in. The outcome is a state, and a disagreement comes with the exact fields.</figcaption></figure>

## What gets compared

The matcher is a static class with no database and no clock. It takes the booked economics, the confirmed economics and the tolerances, and returns an evaluation:

```csharp
public static MatchEvaluation Evaluate(TradeEconomics booked, TradeEconomics? confirmed, MatchTolerances tolerances)
```

It looks at ten fields: product, direction, counterparty, underlying, currency, notional, price, trade date, value date and maturity. It does not stop at the first difference. Someone investigating a break wants the whole picture: a wrong price alone suggests a typing error, while a wrong price, date and notional together suggest that the confirmation is for another trade.

Each difference keeps both values, so the screen can say "Price: 1.271 booked, 1.2745 confirmed" instead of "mismatch".

## Absence is not a disagreement

The first thing the matcher does is handle a missing confirmation:

```csharp
if (confirmed is null)
{
    return MatchEvaluation.Unmatched();
}
```

It would be easy to report a trade without a confirmation as a break. It would also be wrong. A break means both sides spoke and disagree, and someone should call. An unmatched trade means one side has not spoken yet, and the right action may be to wait. Mixing the two fills the break list with trades that have no problem, and a list full of non-problems stops being read.

So there are three outcomes, `Matched`, `Break` and `Unmatched`, and they lead to three different trade states.

## Clean the input once

Names arrive with different capitals and extra spaces. `Helios  Capital Markets` and `HELIOS CAPITAL MARKETS` are the same counterparty. The domain model normalizes when the economics are created: it trims names and collapses spaces, turns the currency into an upper-case three-letter code, rounds the notional to cents and the price to eight decimals. The comparison then ignores case.

It stops there. `Helios Cap. Mkts` is a break, not a guess. A real system would compare identifiers for legal entities and instruments, and names would be for display. The lab has only names, so an unusual spelling costs a manual check. I prefer that to a similarity score that quietly accepts the wrong company.

Creation is also where impossible trades are refused. An FX spot with a maturity date, a forward without one, a value date before the trade date, a negative notional: none of them can exist as an object, so the matcher never has to think about them.

## One convention to know about

On a real confirmation, the counterparty may describe the trade from its own side: you bought, they sold. In this lab confirmations echo the desk's direction, so `Buy` must match `Buy`. The README says so, because it is the kind of convention that is invisible until two systems disagree about it, and then every single trade breaks at once.

## The series

Part 2 is about tolerances, and why one number for price does not mean the same thing for a bond and for a swap. Part 3 follows a trade through its states and shows why a break is replaced, never edited. Part 4 is about concurrent requests, with the bugs they caused.

Next: part 2, tolerances.
