---
title: "markets-trade-verify, part 4: two requests at the same time"
slug: markets-trade-verify-4-two-requests-at-once
date: 2027-01-26
summary: "Three bugs that no single-user test could show: a 500 for a duplicate, the same break opened several times, and a settlement undone by a late match."
series: markets-trade-verify
part: 4
repo: https://github.com/narditech/markets-trade-verify
---

## All the tests were green

The lab had unit tests for the matcher and integration tests against a real SQL Server in a container. All passed. Every one of them sent one request, waited for the answer, and sent the next. A review that sent requests together found three bugs in [markets-trade-verify](https://github.com/narditech/markets-trade-verify).

## Bug 1: the duplicate that answered 500

Booking checks whether the reference already exists and answers `409 Conflict` if so. With two identical requests at the same moment, both checks find nothing, and both try to insert.

The data was never at risk. A unique index on the reference rejected the second insert. But nobody expected that error at that point, so the client got `500 Internal Server Error`. That matters, because a 500 tells a client "try again", while a 409 tells it "this already exists".

The check before the insert is still there, since it gives a good message in the common case. The guarantee is the index, and now its error is translated:

```csharp
catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: DuplicateKeyInIndex or DuplicateKeyInConstraint })
{
    _db.ChangeTracker.Clear();
    throw new ConflictException("A record with this reference already exists.");
}
```

## Bug 2: one disagreement, several breaks

Matching closes the open breaks and opens new ones. Two matches at the same moment each read the same open breaks, each close them, and each open their own. The trade ends up with the same price break twice. An operator sees two problems where there is one.

## Bug 3: the settlement that came undone

This is the serious one. A match reads the trade as `Matched` and starts to compare. Meanwhile, someone settles it. The match finishes and saves the status it computed, `Matched`, over `Settled`.

The rule "a settled trade cannot be matched" was in the code and had a test. It was checked against a copy read before the settlement. The rule was right and the data was old.

## The fix is one line and a loop

Bugs 2 and 3 share a cause: a decision made on a stale read. Entity Framework has optimistic concurrency for that. You choose a column, and every update includes the value you read in its `WHERE` clause. If someone changed the row since, no row is updated and you get an exception.

```csharp
// Every status change sets UpdatedAt, so it doubles as the row version.
builder.Property(trade => trade.UpdatedAt).IsRequired().IsConcurrencyToken();
```

The breaks and the match result are saved in the same call as the trade, so if the trade update fails, none of them are written. That takes care of the duplicated breaks.

Then somebody has to try again. Matching can be repeated safely, because it only depends on what is stored. So the service reads everything again and recomputes, five attempts at most:

```csharp
catch (ConcurrentUpdateException) when (attempt < MaxAttempts)
{
    _logger.LogInformation("Trade {TradeId} changed while it was being matched; attempt {Attempt}", tradeId, attempt);
}
```

On the second attempt the trade is read as `Settled`, and the old rule finally sees the truth and refuses.

Cancelling and settling do not retry. They are a person's decision about what was on the screen. If the trade changed meanwhile, the right answer is `409` and another look, not the machine insisting on the person's behalf.

One detail cost attention. After the exception, the `DbContext` still holds the stale objects, and reading again would return them from memory. That is why the code clears the change tracker before throwing. Without that, the retry would fail five times in a row on the same old copy.

## Is a timestamp a good version?

`UpdatedAt` works because every change goes through a method that sets it. It has a weakness: two changes within the clock's resolution would carry the same value. SQL Server has `rowversion`, a column the database changes on every update, and that would be the standard choice. Using the column that was already there avoided a schema change in this lab. In a system with more writers I would pay for the migration.

## Testing for time

The first two bugs are tested by force: several identical requests at once, five rounds, and the result must be exactly one booking or exactly one open break. A test like that can pass by luck on broken code, so the rounds reduce the luck without removing it.

The third is tested by construction. The test loads the trade in one scope, settles it through the API, and only then runs the match in the first scope, which still holds the old copy. There is no race and no luck. The dangerous order is written down, step by step. When I can build the bad interleaving by hand, I prefer it to throwing requests at the server and hoping.

## Closing the series

The matching rules took one static class. Most of the lab is about what surrounds a verdict: what a tolerance means, how a disagreement is remembered, and what happens when two people act at once. It still has no authentication, no outbox and one tolerance for all products. It is a study, and those are the next things I would build.

The code is in the [repository](https://github.com/narditech/markets-trade-verify).
