# Vedic extensions / वैदिक विस्तार

Administrators open **विकास केंद्र** (Development Center in English). It contains
business rules, a table/column catalog, typed data operations, a debugger, and
execution/background-job history. Script authoring and schema changes require an
active administrator account. The existing ten UI languages apply to this workspace.
Names, script source, identifiers, diagnostic output, and business data remain as authored.

## Runtime and capabilities

This uses the actual MIT-licensed Vedic 3.1.3 interpreter, pinned to upstream commit
`c855097c79b6222ec13ad878bf032063a9263c9a`, with the bounded host and resumable
debugger changes documented in `vendor/vedic-core/UPSTREAM.md`. Bhash continues to
own HTTP authentication, CSRF checks, ticket workflows, approval gates and persistence.
The same WebAssembly interpreter runs in a browser Worker for client scripts and
in Wasmtime through a private loopback Python host for server scripts. Developer
source is never evaluated as JavaScript, Python, SQL, or shell commands.

Scripts have no filesystem, process, stdin, imports, network, DOM, or authentication
table access. A single explicit host interface provides these capabilities:

| Vedic function | Arguments and result |
| --- | --- |
| `खोजो` | `(table, conditions = [], limit = 50, columns?)` returns rows |
| `जोड़ो` | `(table, [[column,value], ...])` returns the inserted row |
| `बदलो` | `(table, conditions, [[column,value], ...])` returns affected count |
| `मिटाओ` | `(table, conditions)` returns affected count |
| `सूचना` | `(text, level?)` emits an informational message |
| `रद्द` | `(reason)` rejects the current operation |
| `वद` | Captured Vedic console output |

`current` / `वर्तमान`, `previous` / `पूर्व`, and `context` / `संदर्भ` are
aliases. Context includes the operation, table, timing, actor role/team and
permissions. Previous is null on creation. Database identifiers use stable ASCII
technical names; labels and source support Devanagari and other Unicode scripts.

```text
यदि (वर्तमान.priority == "1") {
  सूचना("अति आवश्यक टिकट");
}
```

Before-create rule that writes a custom field:

```text
वर्तमान.u_score = ७;
```

Custom-table CRUD, after creating `u_orders` and its integer `u_amount` column:

```text
मान आदेश = जोड़ो("u_orders", [["u_amount", १२०]]);
मान मिले = खोजो("u_orders", [["u_amount", ">=", १००]], २०);
बदलो("u_orders", [["id", "=", आदेश.id]], [["u_amount", १५०]]);
मिटाओ("u_orders", [["id", "=", आदेश.id]]);
वद(मिले);
```

Conditions are ANDed `[column, operator, typedValue]` triples. Operators include
`=`, `!=`, `<`, `<=`, `>`, `>=`, `in`, and `contains`. OR groups take the shape
`["or", [["u_amount","=",100],["u_amount","=",150]]]`. Conditions nest to
depth four, have at most 32 clauses per group, and `in` accepts at most 32 values.
Identifiers are validated and values are bound as SQLite parameters.

## Tables, types, and access

The catalog exposes actual tables and column types, including protected system
metadata. It never exposes account passwords or session contents. Create additive
tables and columns with technical names starting `u_`. Types are `text`, `integer`,
`decimal` (SQLite REAL), `boolean`, and `datetime` (ISO timestamp with timezone). Required columns
need a valid default when added. Existing columns cannot be dropped, renamed,
overwritten or retyped. Custom tables include system-managed ID, creator, team,
timestamps and row version. Those fields cannot be forged by a script.

Custom tables support full CRUD. Access defaults to **owner**; administrators may
explicitly choose **team** (creator or the actor's team) or **shared** (all users).
Writing also requires the existing `records.write` permission. Core `records` and
`assets` can be extended with custom columns and queried; scripts can update their
custom fields subject to the existing team/asset permissions. Core ticket/asset
creation and built-in field changes continue through their normal Bhash APIs;
deletion of core records is protected to preserve workflow and audit history.
Other readable business tables are query-only. Authentication and extension-internal
tables are blocked even for scripts authored by administrators.

All execution uses the **initiating user's** current permissions. Publishing a rule
as an administrator does not give that rule administrator access when another user
triggers it. Regular users see their own tickets; service roles also see their team's
tickets. Shared schema changes remain administrator-only.

## Hooks and versions

Supported ticket events: create, update, assign, team, comment, and approve. Assets
and relations support create; custom tables support create, update and delete. Client
scripts additionally support form load and field change on the new-record form.
Client code runs in a Worker, receiving record values and messages rather than DOM access.

Rules have server/client target, before/after timing, sync/async mode, and ascending
sequence (ID breaks ties). Before rules are always synchronous so rejection has a
defined meaning. Save creates or updates a draft; validate parses using real Vedic;
publish creates an immutable version. Draft edits do not alter published behavior.
Pause prevents new executions and cancels pending jobs. Activate selects a previous
published version. Existing queued jobs retain their pinned source version.

Server synchronous hooks, their CRUD, core ticket/asset changes and success traces
commit in one SQLite transaction. A failing before or after hook rolls all of them
back. Before hooks may modify writable input fields on `वर्तमान`; protected fields
remain protected. After-hook current is read-only: use CRUD functions explicitly.
Foreground client-before CRUD is staged in a short-lived working copy and joins
the same server transaction, with actor-policy and data/schema revision checks.
Client scripts remain advisory; enforce mandatory business validation on the server.

Server asynchronous after-hooks use a durable SQLite queue, execute outside the
request, and re-check the initiating account and originating record access. Jobs
have a lease for crash recovery, transactional writes, error traces, and explicit
administrator retry. Transient database errors get up to three attempts. Vedic
failures are retained as failed jobs. Browser asynchronous after-hooks last only
while the page is open; durable work belongs on the server. Browser after/load/change
CRUD uses independent authenticated transactions and cannot roll back a completed save.

## Debugging

Choose **डिबगर**, or open an existing rule in it. Select server/client, table,
optional record ID, optional simulated user, current-record JSON and comma-separated
source-line breakpoints. Start pauses before execution. Continue, step into, step
over, step out and stop operate on the same suspended interpreter: prior host calls
are not replayed. The snapshot shows current line, globals, frame locations, stack
slots and captured output. Runtime failures preserve the exception stack.

Both debugger targets use an isolated working database, including their host CRUD
and nested rules. Debugging never publishes source, commits live rows, or enqueues
live jobs. Only administrators can debug or choose a simulated user, whose row and
action permissions still apply. Sessions close on completion, stop, navigation or
logout, with a ten-minute expiry as a fallback.

## Limits and operation

Each WASM instance has a 16 MiB linear-memory maximum, 200,000 VM instructions,
and bounded logs/JSON. Server invocations additionally use Wasmtime fuel and a
two-second interrupt deadline; operation host calls have a three-second deadline.
Source is limited to 64 KiB. Queries return at most 100 rows, mutations affect at
most 1,000 matched rows and require an explicit condition. Working copies cap each
table at 10,000 authorized rows and total copied data at 8 MiB. There are at most
16 matches per event/mode, synchronous nesting and asynchronous chain depth three,
1,000 queued/running background jobs, two concurrent debug sessions,
100 authored rules, 32 custom tables, and 80 total columns per extensible table.
The interface reports exceeded limits; it does not silently scan unlimited data.

`scripts/build-runtime.sh` builds the locked Rust interpreter; `scripts/build.sh`
builds both Bhash and WASM. Install `extensions/requirements.txt`, then launch with
`SEVA_TEST_JAR=build/seva.jar python3 scripts/start_platform.py --db=data/seva.db --port=8080 --local=true`.
The supervisor generates a private RPC bearer token per process. Only Bhash is
publicly exposed; the capability host binds loopback and rejects unauthenticated RPC.
Production uses the same supervisor inside the non-root container and existing volume.
CI requires interpreter/data tests, real Bhash transaction/job/debug tests, and
Chromium/Firefox/WebKit desktop/mobile browser and accessibility tests before deployment.
The Bhash asynchronous socket listener admits at most 16 connections. Business
handlers remain serialized on one Bhash dispatcher; idle speculative browser
connections cannot block a Worker download or a subsequent API request.
