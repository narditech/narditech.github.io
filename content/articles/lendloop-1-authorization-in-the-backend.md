---
title: "lendloop, part 1: the button is not the permission"
slug: lendloop-1-authorization-in-the-backend
date: 2027-01-27
summary: "A neighborhood tool-lending board, and where the rule "only the owner approves a loan" really lives."
series: lendloop
part: 1
repo: https://github.com/narditech/lendloop
---

## A drill, a ladder, and who may say yes

[LendLoop](https://github.com/narditech/lendloop) is a small board for neighbors who lend tools to each other. Someone lists a ladder, someone on the block asks for it from Friday to Sunday, and the owner approves, declines, or later marks it returned. It is built with Next.js, Clerk for sign-in, Convex for data and functions, and n8n for two automations.

The domain fits in a paragraph, and that makes it a good place to look at authorization without distraction. Every rule can be said out loud: you cannot borrow your own ladder, only the owner approves, and only the owner says it came back.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ahll1)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#ahll1)}
</style><svg viewBox="0 0 760 300" role="img" aria-label="LendLoop: browser and n8n both reach Convex, which holds the authorization and the data"><defs><marker id="ahll1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="30" width="150" height="80" rx="10"/><text class="t" x="85" y="60">Browser</text><text class="s" x="85" y="80">Next.js UI</text><text class="s" x="85" y="97">hides buttons</text><rect class="box" x="10" y="190" width="150" height="80" rx="10"/><text class="t" x="85" y="220">n8n</text><text class="s" x="85" y="240">automations</text><text class="s" x="85" y="257">shared HMAC key</text><rect class="box" x="300" y="110" width="190" height="80" rx="10"/><text class="t" x="395" y="140">Convex functions</text><text class="s" x="395" y="160">who may do what</text><text class="s" x="395" y="177">date rules</text><rect class="box" x="610" y="110" width="140" height="80" rx="10"/><text class="t" x="680" y="140">Data</text><text class="s" x="680" y="160">tools, loans</text><text class="s" x="680" y="177">loan events</text><path class="arr" d="M160 70 H395 V105"/><path class="arr" d="M160 230 H395 V195"/><path class="arr" d="M490 150 H605"/><text class="lbl" x="270" y="60">Clerk session</text><text class="lbl" x="270" y="250">signed request</text>
</svg><figcaption>Two ways in, one place that decides. The interface only hides what the backend would refuse.</figcaption></figure>

## Hiding a button is a courtesy

The interface shows "Approve" only to the owner. That is good design and no protection at all. Convex functions are public endpoints. Anyone signed in can open the browser console and call `loans.decide` with any loan id they know.

So the check sits in the function that touches the data:

```typescript
const actor = actorFrom(await requireUser(ctx));
const loan = await ctx.db.get(args.loanId);
if (!loan) throw new Error("NOT_FOUND");
assertAllowed(canDecideLoan(actor, loan));
if (loan.status !== "requested") throw new Error("INVALID_STATE");
```

`requireUser` takes the identity from the verified session and loads the matching row. No function accepts "who am I" as an argument. The only thing the client supplies is which loan.

The Next.js pages also redirect visitors who are not signed in. If that redirect broke tomorrow, the visitor would see an empty shell and errors, and no data.

## Policies you can read in one minute

All the rules sit together in `convex/lib/authz.ts` as small functions with no database access:

```typescript
/** Approve or decline. Only the owner of the tool, even if the actor is an admin. */
export function canDecideLoan(actor: Actor, loan: Owned): boolean {
  return actor.id === loan.ownerId;
}
```

Because they are plain functions, the tests can go through the combinations quickly: member, owner, borrower, admin. Because they are together, a reviewer can read the whole policy without opening the features.

## The admin who cannot approve

Look at that comment again. An admin can remove any listing, read every loan and mark someone as a trusted lender. An admin cannot approve a loan of somebody else's tool.

The usual shortcut is `if (isAdmin) return true` at the top of every check. It is convenient, and it means that one compromised or careless account can do everything. Here the question was what an admin needs in order to do the job. Moderating the board, yes. Lending out a neighbor's ladder, no. It is not the board's ladder.

There is a limit on removal too: a listing cannot be removed while an approved or overdue loan is open on it. Otherwise the record of who has the ladder would lose its context at the worst moment.

## How the first admin appears

Somebody has to be the first admin, and a checkbox in the app would be a hole. The ids are in a server variable, `LENDLOOP_ADMIN_CLERK_IDS`. When a user in that list signs in, the row is promoted.

Removing an id from the list does not demote the person. This is a decision with two sides. If a deployment loses the variable by accident, nobody loses access in silence. On the other hand, revoking an admin takes an explicit change in the database, and whoever runs it must know that. The README says so.

## The public page shows two fields

Visitors see which tools are available before signing in. The function behind that list returns the name and the category, and nothing else:

```typescript
export function toPublicTool(tool: { name: string; category: string }) {
  return { name: tool.name, category: tool.category };
}
```

It picks what goes out instead of deleting what should not. The difference shows up a year later, when someone adds a phone number to the table. With a list of fields to hide, the new one leaks until somebody remembers. With a list of fields to show, it stays inside. A test fails if a third key ever appears.

## What is missing

There is no rate limit, so a signed-in user could create listings in a loop. The lists have no pages, which is fine for one block and wrong for a city. And the "owner marks the return" rule is awkward when the owner is traveling. These are in the README, next to what I would do about each.

Next: part 2, the calendar rules and the bug they hid.
