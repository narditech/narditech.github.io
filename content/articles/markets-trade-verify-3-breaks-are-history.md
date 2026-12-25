---
title: "markets-trade-verify, part 3: a break is history, so never edit it"
slug: markets-trade-verify-3-breaks-are-history
date: 2027-01-25
summary: "The states of a trade, why matching again replaces a break, and why closing a break does not make the trade agree."
series: markets-trade-verify
part: 3
repo: https://github.com/narditech/markets-trade-verify
---

## A trade has a life

The matcher gives a verdict, and the trade has to live with it. In [markets-trade-verify](https://github.com/narditech/markets-trade-verify) a trade is `Booked`, `PendingMatch`, `Matched`, `Break`, `Cancelled` or `Settled`. The rules for moving between them sit in the `Trade` class, whose setters are private. Code outside cannot assign a status. It can only ask for something to happen:

```csharp
public void MarkSettled(DateTimeOffset now)
{
    if (Status != TradeStatus.Matched)
    {
        throw new DomainException("Only a matched trade can be marked settled.");
    }
```

Settled and cancelled are final. A trade in one of them cannot be matched again or cancelled. Everything else can be matched again, and that is the normal case: confirmations get corrected.

## The order of arrival does not matter

A confirmation can reach the system before the booking. The desk may be late, or the counterparty fast. The service accepts it, stores it, and does nothing else, because there is no trade to compare. When the booking arrives, it looks for a confirmation with the same reference and matches at once.

In the other order, booking first, the arrival of the confirmation triggers the match. Both paths end in the same place, and an integration test covers the less obvious one.

A counterparty may also send several confirmations for one trade, a wrong one and then a correction. All of them are kept, and the latest is the one compared.

## Superseded is not resolved

When a trade is matched again, what happens to the breaks from the previous run? Deleting them would erase the fact that the two sides disagreed yesterday. Updating them would be worse, because a price break that changes its values looks as if the first ones never existed.

So the old ones are closed and new ones are opened:

```csharp
foreach (var openBreak in openBreaks)
{
    openBreak.Supersede(now);
}
```

A break has three states. `Open` means someone should look. `Resolved` means a person closed it. `Superseded` means a later run replaced it. The last two both mean "not on today's list", and they are different facts. If you count how many breaks people actually worked on, only one of them belongs in the number.

The cost is noise in the history. Run the match ten times on a trade that still disagrees, and you get ten results, nine superseded breaks and one open. The current list stays clean, and the history grows. For an audit I prefer that direction.

## Closing a break does not make the trade agree

There is an endpoint to resolve a break, and it does less than people expect. It marks the item as resolved and leaves the trade in `Break`.

The first instinct is to call that a bug. The operator dealt with it, so why is the trade still red? Because the two records still disagree. The operator may have called the counterparty and agreed on the price, but the confirmation in the system still has the old one. If resolving the item turned the trade into `Matched`, a click would do what only matching data should do, and that trade could then be settled.

The way to `Matched` is a corrected confirmation and another match. An integration test holds this rule, because it is the kind that a well-meaning change would "fix".

## Telling the rest of the world

The service publishes three events: `trade-booked`, `confirmation-received` and `break-detected`. Locally they go to an in-memory log. With configuration they go to Azure Service Bus queues.

The publication happens after the database commit, and a failure is logged and swallowed:

```csharp
catch (Exception exception)
{
    logger.LogError(
        exception,
        "Failed to publish {EventType} for {TradeReference}. The database change was kept. Delivery is best-effort and this lab has no transactional outbox.",
```

That is a real gap, and the log message says it. If the process stops between the commit and the publish, the event is lost and nobody retries. A consumer could miss a break. The usual answer is a transactional outbox, where the event is a row written in the same transaction and sent later. I built that in [market-events-go](/articles/market-events-go-3-transactional-outbox/), and here I kept the simpler version on purpose. It is fine while the events are only a notification and the database is the source of truth. The day another system acts on `break-detected`, it stops being fine.

Next: part 4, two requests at the same time.
