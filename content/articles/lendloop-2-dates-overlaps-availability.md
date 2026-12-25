---
title: "lendloop, part 2: a date range is harder than it looks"
slug: lendloop-2-dates-overlaps-availability
date: 2027-01-28
summary: "Inclusive days, overlapping loans, and a tool that stayed on the available list while it was in someone else's garage."
series: lendloop
part: 2
repo: https://github.com/narditech/lendloop
---

## Friday to Sunday

A loan has a start day and an end day. That sounds finished until you ask three questions. Is Sunday included? What is "today" for a server? And when exactly is a tool unavailable?

This part is about how [LendLoop](https://github.com/narditech/lendloop) answers them, and about a bug that came from answering the third one only half way.

## Days, not moments

A loan is about days, so the dates are stored as days: `"2026-06-03"`, with no time and no zone. Strings in that format sort the same way as the dates they represent, so comparing them with `<` is correct. The code first checks that the text is a real calendar date, because `2026-02-30` has the right format too.

"Today" is the UTC day. For a street in the Americas that is wrong for a few hours every evening, when the server already thinks it is tomorrow. The right answer is the neighborhood's time zone as a setting. I documented the limit and left it.

## Do two ranges overlap?

People tend to draw the cases: one inside the other, one before, a partial overlap on the left. The whole thing is one line:

```typescript
/** Inclusive calendar ranges. Sharing either endpoint counts as an overlap. */
export function rangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}
```

The interesting part is `<=` against `<`. With `<=`, a loan that ends on Sunday blocks another that starts on Sunday. The code cannot know which one is right. It depends on whether a ladder can go back in the morning and out again in the afternoon. For neighbors I chose the stricter version, and a test holds the choice.

Not every loan blocks. Only approved and overdue ones do. Two people may ask for the same weekend, and the owner picks. That is why the overlap is checked twice, once when the request is made and again when it is approved, since another request may have been approved in between.

The second check runs in the same Convex mutation that writes the approval. Mutations there are transactions, so two approvals at the same moment cannot both pass.

## The tool that was not there

Each tool has a stored status, `available` or `lent`, so the public list can use an index. The status was recalculated when a loan was approved and when it was returned.

Now follow a loan approved on Monday for Wednesday to Thursday. On Monday the tool is still at home, so `available` is right. On Wednesday the neighbor picks it up, and nothing happens in the system: no approval, no return. The ladder is out, and the board says it is available.

The code was correct at every moment it ran. It did not run at the moment that mattered, because the moment was only a date going by.

The fix is a daily job just after midnight UTC, which recalculates the status with the same function used elsewhere:

```typescript
// Dates are UTC days, so availability changes just after midnight UTC.
crons.daily("refresh tool availability", { hourUTC: 0, minuteUTC: 1 }, internal.tools.refreshAvailability, {});
```

The test moves a fake clock through the days of the loan and checks the public list on each one: listed on Monday, gone on Wednesday, still gone on the day after the loan ends, and back only when the owner says it returned.

## Store it or compute it?

There was another option: do not store the status at all, and compute it from the loans every time. Then it can never be stale. The cost is reading the loans of every tool to show a list.

Whenever you store something you could compute, you accept a duty to update it at every event that changes it. The easy ones have a name in the code, like approve and return. The one that gets forgotten is time. A good question for any stored status is whether it can change while nobody is doing anything. If it can, it needs a clock.

## Late is not a kind of returned

One more detail in the same function. An approved loan past its end date still counts as out. It would be tidy to free the tool when the range ends, and it would be false. The ladder is not back because the calendar says it should be. It is back when the owner says so.

The loan becomes `overdue` through a daily automation, which lives outside the application and has to prove who it is. That is the last part.

Next: part 3, signed webhooks and safe retries.
