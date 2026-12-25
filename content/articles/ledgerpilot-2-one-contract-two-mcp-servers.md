---
title: "ledgerpilot, part 2: one tool contract, two MCP servers"
slug: ledgerpilot-2-one-contract-two-mcp-servers
date: 2026-12-29
summary: "The same nine finance tools are served from TypeScript inside the web app and from Python for desktop clients. One JSON file keeps them honest."
series: ledgerpilot
part: 2
repo: https://github.com/narditech/ledgerpilot
---

## Why two servers

The web app is a Node application, so its copilot needs the finance tools inside the same process as the request. Desktop clients such as Claude Desktop and Cursor work differently: they start a local program and talk to it over standard input and output. In [LedgerPilot](https://github.com/narditech/ledgerpilot) the first server is TypeScript and the second one is Python.

Two implementations of the same tools is usually a smell. Here I wanted it, because it forces a question most projects can avoid: what exactly is the tool, apart from the code that runs it?

## The contract is a file

The answer is `shared/tool-contract.json`. It holds the name, the description, the write flag and the input schema of each tool:

```json
{
  "name": "get_overdue_invoices",
  "description": "List open invoices whose due date is before the as_of date.",
  "write": false,
  "input_schema": {
    "type": "object",
    "additionalProperties": false,
    "required": ["as_of"],
```

The description says what counts as overdue: open, and due before the date. An invoice due today is not overdue. When the rule is only in code, each implementation gets to have its own opinion about that day.

Next to it sit the sample ledger, the vendor rules, the answer schema and the evaluation scenarios. Both languages read the same files.

## TypeScript, inside the request

The web app does not call the tool functions directly. It starts an MCP server and a client in memory and connects them:

```typescript
const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
const client = new Client({ name: "ledgerpilot-agent", version: "1.0.0" });
await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
```

This looks like ceremony, since a function call would be shorter. What it buys is that the agent only knows how to speak MCP. Replacing the in-memory pair with a remote server would not touch the agent loop, and a tool result has to survive being turned into JSON, as it would in production.

The server is created per request with a ledger already loaded for one user. The user id is an argument of `createLedgerServer`, not of any tool.

## Python, for the desktop

The Python server registers the same nine tools with ordinary functions:

```python
@mcp.tool()
def get_overdue_invoices(as_of: str) -> str:
    """List open invoices whose due date is before the as_of date."""
    return _call("get_overdue_invoices", {"as_of": as_of})
```

These signatures are written by hand, so they can drift from the JSON file. One test compares the registered names with the contract, which catches a missing or renamed tool. It does not compare descriptions or argument types. Generating the functions from the contract would close that gap, at the cost of code that is harder to read. For nine tools I chose the readable version and the test.

## The approval moves

There is one difference in behavior between the two worlds, and it is deliberate.

In the web app, the agent loop stops write tools and stores a proposal (part 1). A desktop client has its own loop, which I do not control. There, `categorize_transactions` is a real write, and the confirmation comes from the client's own prompt before it runs a tool.

So the same tool has two different gates. Both servers say, in their descriptions, that write tools should run only after a person approves, but a description is not enforcement. If someone sets their client to approve everything, the write runs. That is a fair trade on your own machine with sample books, and a bad one for a shared server with real money in it. For that case I would make the server itself create the proposal, so the gate travels with the tool.

## Where the writes land

The Python server works on the sample ledger in memory, so its writes disappear when the process ends. The standalone TypeScript server, `npm run mcp`, can read a user's books from Postgres, but it saves writes to a local JSON file. Neither one changes the hosted books. Only an approval in the web app does that, inside a database transaction, which is the subject of part 4.

## Was the second implementation worth it?

It cost about 700 lines of Python in `engine.py`, a second copy of the agent loop included. In return, every rule had to be written down somewhere both could read. The date boundaries, the sort order of results, what "uncategorized" means and which matches are good enough to propose all became explicit, because the two versions had to agree.

How I know they agree is the next part.

Next: part 3, fifteen evaluation scenarios that both languages must pass.
