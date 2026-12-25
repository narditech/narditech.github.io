---
title: "lendloop, part 3: webhooks that prove who sent them"
slug: lendloop-3-signed-webhooks-safe-retries
date: 2027-01-29
summary: "Two automations run outside the app. Each message is signed, each retry is safe, and one replay window is left open and documented."
series: lendloop
part: 3
repo: https://github.com/narditech/lendloop
---

## A door for machines

[LendLoop](https://github.com/narditech/lendloop) has two jobs that do not belong in a user's click. When someone requests a tool, the owner should hear about it. Once a day, somebody has to look for loans that are late. Both run in n8n, a workflow tool that lives in its own container.

n8n has no user session. So the app needs a second way in, for a machine, and an open HTTP endpoint that marks loans as overdue is not something to leave unguarded.

## Commit first, notify later

The request itself never waits for n8n. The mutation saves the loan and schedules the notification in the same transaction:

```typescript
await ctx.scheduler.runAfter(0, internal.notifications.deliverLoanRequested, { loanId });
return loanId;
```

If n8n is slow or down, the neighbor still gets an answer, and the delivery is retried on its own, after 0.5, 1.5 and 4.5 seconds. It retries on server errors and on 429. It does not retry on the other 4xx, because a rejected signature will be rejected again.

If the save fails, nothing is scheduled. There is never a notification about a loan that does not exist.

## The signature

Both sides share a secret. The sender computes an HMAC-SHA256 over the timestamp and the body, joined by a dot, and sends the result in a header. The receiver computes it again and compares.

The timestamp is inside the signature for a reason. In a separate header that nobody signs, an attacker could keep the body and refresh the time. Messages more than five minutes old, or five minutes in the future, are refused.

Three details are easy to get wrong:

- **Sign the bytes you send.** JSON has no fixed key order. The code sorts the keys before signing, so a message parsed and written again still gives the same text.
- **Compare in constant time.** Returning at the first different character tells an attacker how much was right. The comparison walks the whole input.
- **Fail closed.** With no secret configured, the endpoint answers an error. It never treats "nothing to check" as "valid".

The responses are signed too. The daily workflow acts on the list of late loans it receives, so it checks that the list came from the app.

## The daily pass

Every morning n8n asks which loans are late, logs a reminder for each one, and writes back that it did. The two calls are separate, so the workflow can stop between them. Then n8n runs again, and some loans are processed twice.

The write is built for that. Each reminder has a key made from the loan and the day:

```typescript
export function reminderKey(loanId: string, asOf: string): string {
  return `reminder:${loanId}:${asOf}`;
}
```

If an event with that key exists, nothing is written, and the answer says `duplicate`. The change to `overdue` has its own key without the day, because it happens once in the life of a loan, while reminders can repeat every day.

The app builds these keys itself. n8n receives one in the list, but the write-back only takes the loan ids and the day. A caller that could choose the key could also choose a new one each time, and the protection would be gone. The day is limited as well: today or up to two days back, never the future.

## The minimum in the message

The payload has ids, the tool's name, the dates and first names. No email and no phone, and a test fails if one appears.

This costs something. The workflow only logs the reminder, and sending a real email would need the address. The easy path is to add it to the message, and then every execution log in n8n holds the contact details of the whole street. The better path is to have the app send the email, since it can already get the address. That is still to be built.

## The window I left open

A signed message can be sent again within five minutes, and the signature is still valid. For the write this changes nothing, because the second time finds the key and stops. For the endpoint that lists late loans, someone who captured a request could read the answer again: tools and first names.

Closing it takes a table of used signatures, kept for five minutes. I did not build it, and `docs/SECURITY.md` says so. I would do it before running this for real people, along with a second accepted key, so that the secret can be changed without stopping both sides at the same minute.

I think a security note should have a section like that. If it lists only what is protected, the reader has to guess the rest.

## Closing the series

A board for lending ladders ended up touching permissions, calendars, retries and signatures. The three parts share a habit: decide in one place, near the data, and write down what was left out. It has not been run for a real neighborhood, and no automated test covers a real sign-in. That path is described in the setup guide and left to the reader.

The code is in the [repository](https://github.com/narditech/lendloop), and the [production notes](https://github.com/narditech/lendloop/blob/main/docs/PRODUCTION.md) list what I would do next.
