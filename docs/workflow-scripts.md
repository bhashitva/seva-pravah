# Vedic workflow steps / प्रवाह में वैदिक चरण

Administrators open **कार्यप्रवाह → प्रवाह संपादक**, create/edit a flow, and choose
**＋ वैदिक चरण जोड़ें** inside the main path or a conditional branch. Give the step
a name, choose its placement and execution mode, and enter Vedic source. **स्रोत
जाँचें** uses the real Vedic parser. Save the draft, review the preview, and publish.
Publication validates every script again on the server; an invalid draft cannot
replace the published version. Removing steps requires an explicit complete flow
definition, so older API clients cannot accidentally erase existing script logic.

## Placement and execution

Each path has its own scripts. Only the first matching path executes. Placement is
either **टिकट बनते समय** (`after_step: "0"`) or after a numbered approval position
(`"1"` through `"5"`). Scripts at the same position run in the displayed order;
move them up/down with the step controls. The preview interleaves scripts and
approvals in their actual execution order. Removing an approval moves later script
placements back one position; disabling approvals moves the main path's scripts to
creation. Review the preview before publishing such changes.

Creation scripts run after the ticket has an ID and its selected path, review
teams and approval rows have been prepared. Approval scripts run after the decision
and team handoff are prepared. Both operations are still inside the original Bhash
transaction. Script queries see the current record and the updated approval/path
snapshot, including changes from preceding synchronous scripts.

**समकालिक / sync** steps finish before the operation commits. `रद्द(...)`, a runtime
error, forbidden access or an exceeded limit rolls back ticket creation or the
approval decision, all synchronous script writes, and any jobs queued by that
operation. A rejected approval skips remaining waiting scripts. It does not run
the approved-position scripts. Already queued asynchronous work remains independent.

**असमकालिक / async** steps enter the durable job queue in the same transaction.
They do not gate or pause an approval. They execute independently after commit;
do not rely on asynchronous completion order or use them as approval barriers.
Account activation, current permissions and access to the originating ticket are
checked again at execution. Errors and administrator retries appear in **विकास
केंद्र → निष्पादन इतिहास**. Job completion/failure updates the ticket's script
receipt. Refresh the ticket to see **waiting / queued / succeeded / failed / skipped**
progress, localized in the display language. Runtime stack/log details remain
administrator-only; ticket progress follows the existing record visibility rules.

## Context and data access

### Test a draft step before publishing

In the flow editor, choose **डिबगर** on any Vedic step, including a step in a
conditional branch. Enter **नमूना टिकट (JSON)** and optional **उपयोगकर्ता के रूप
में** (an active account username); leaving it blank runs as the administrator.
Comma-separated source line numbers set breakpoints. **डिबग शुरू करें** pauses
before the first statement. Use **अगली पंक्ति**, **अगला कथन**, **बाहर आएँ**, or
**जारी रखें** to step into, step over, step out, or continue to a breakpoint.
The highlighted source line and **चर, कॉल स्टैक और लॉग** panel show variables,
stack frames, current data, runtime errors, messages and staged table effects.

The step's **डिबगर** button tests that selected step's unsaved source, not an entire workflow or automatic
branch selection. The selected branch, placement and approval definitions supply
`context.workflow`, with synthetic approval rows marked approved up to that
placement. Earlier scripts are not replayed; supply their expected custom-field
values in the sample. Both sync and async steps execute interactively in this
debugger; no background worker is started for the sample. The current record is
read-only, matching published execution. Use typed CRUD for custom fields.

Each session uses a separate in-memory working copy and a synthetic ticket with
ID `-1`, creator set to the selected actor, and draft flow/version `-1`/`0`.
Sample fields accept existing ticket column names and their real types, including
custom `u_` columns. Identity, creator, revision, created/updated timestamps and
team are supplied by the debugger; do not put those fields in sample JSON.
Other readable rows retain the selected actor's existing record permissions.
Writes, rule side effects and queued jobs stay in the working copy and are never
committed to the live database. Stop, completion, errors or closing the dialog
discard that copy. Editing sample data requires stopping and starting a new run.
Closing the debugger returns focus to its step button and preserves the flow
draft. A debugger session cannot be used by another administrator; abandoned
server sessions expire after ten minutes. Existing runtime and session limits apply.

CI requires the workflow debugger API integration test and its browser/keyboard/
accessibility scenario across Chromium, Firefox, WebKit and both mobile projects
before deployment, alongside the existing workflow execution and rollback checks.

### Simulate the entire draft workflow

Choose **पूरे प्रवाह का परीक्षण** in the flow editor to test its current, unsaved
definition. Enter sample ticket JSON and optionally a creator username in
**उपयोगकर्ता के रूप में**. **डिबग शुरू करें** checks the workflow's ticket type
and priority, then chooses the first matching conditional branch in display
order, falling back to the main path. A trigger mismatch is shown explicitly.
The simulation timeline and JSON inspector show the selected path, condition
checks, ticket values, approvals, script receipts, queued steps, actors and events.

Each synchronous Vedic step pauses at its first statement. Existing breakpoint,
variable, stack and step/over/out/continue controls apply to the active source.
Continue finishes that source and pauses at the next script. Breakpoints are
cleared when moving to a different script; set them for the displayed source.
Earlier script CRUD changes remain available to later steps in the working copy.

At an approval boundary, enter an optional **निर्णय देने वाला उपयोगकर्ता** and
reason, then choose **स्वीकृत करें** or **अस्वीकार करें**. A blank decision user
uses the administrator who opened the debugger. The selected reviewer must have
approval permission and access to that review team, matching real ticket review.
Approving advances one step, updates the ticket's team/status and approval context,
and runs that boundary's scripts. Rejection skips future waiting approvals and
scripts, retaining already queued background steps. The creator account remains
the synthetic ticket's owner throughout.

Asynchronous steps queue without blocking approvals. **पृष्ठभूमि चरण चलाएँ**
starts the first queued step interactively, under its original actor and frozen
transition context. You may run it between approvals or after the final decision.
This is one explicit scheduling order for testing; production background timing
is independent and is not guaranteed to match that order. Failed background steps
roll back their own writes and show a failed outcome without undoing approvals.
Synchronous failures roll back their entire simulated creation/approval transition,
including other writes and jobs queued by that transition. Earlier successful
transitions remain visible in the inspector. Restart to try a failed transition again.

The entire workflow stays in one bounded in-memory copy. No real ticket, draft,
approval, script receipt or job is saved, and the real job worker never receives
these simulated jobs. All source, path and approval limits still apply. Current
account permissions are checked for each action and data access. Tests cover this
draft workflow's routing and Vedic steps; unrelated global ticket before/after
rules are not automatically replayed. Business rules invoked by script CRUD still
run in the private copy; their queued side effects remain staged and are discarded.
This is an execution debugger, not a performance or external integration simulator.

CI explicitly requires the whole-workflow API integration test, as well as the
full browser and accessibility matrix, before deployment. The regression checks
first-match routing, fallback, trigger mismatch, approval handoffs/permissions,
rejection, script ordering and current values, background work, rollback and
unchanged live database state.

The source is interpreted by the existing bounded server-side Vedic runtime.
`वर्तमान` / `current`, `पूर्व` / `previous`, and `संदर्भ` / `context` remain available.
During workflow execution, `संदर्भ.workflow` includes `flow_id`, `version`,
`path_position`, `path_name`, `work_team`, `step_position`, `step_name`, `after_step`
and `mode`, along with the transition's approval snapshot. The actor is the ticket
creator for creation, or the person making the approval decision. Publishing as an
administrator does not grant that actor administrator access. A team handoff can
remove the outgoing reviewer's ability to query/update the ticket; context does
not grant extra database permissions.

`वर्तमान` is read-only in a workflow step. Use the typed CRUD capabilities for
custom tables and permitted custom ticket/asset fields. Base workflow/security
tables remain protected. For input normalization before ticket routing, use a
before-create business rule in the development center instead.

For a custom owner-scoped table `u_log` with a text column `u_note`:

```text
जोड़ो("u_log", [["u_note", संदर्भ.workflow.step_name]]);
वद(वर्तमान.id);
```

For an integer ticket column `u_score`, when the actor has write access:

```text
बदलो("records", [["id", "=", वर्तमान.id]], [["u_score", ७]]);
```

Scripts may query approval rows with matching conditions:

```text
मान चरण = खोजो("record_approval_steps", [["record_id", "=", वर्तमान.id]], १०);
वद(चरण);
```

See [the extension guide](extensions.md) for the capability API, sandbox, typed
conditions, permissions and the isolated development-center debugger. Workflow
steps use the same interpreter and limits; they do not add filesystem, network,
JavaScript or arbitrary SQL access.

## Versions, compatibility and limits

The saved API definition has a `scripts` array on the main flow and each branch:

```json
{
  "scripts": [
    {"name": "लेखा", "after_step": "0", "mode": "sync", "source": "वद(वर्तमान.id);"}
  ]
}
```

Each publication snapshots script source, mode, placement and ordering with the
flow version. Existing tickets and queued jobs keep their original path/source
when the flow is edited, republished or paused. Pausing affects new tickets; it
does not cancel an in-flight workflow's scripts. The queue reloads executable source
from the immutable published definition and verifies the ticket/job receipt.

There are at most eight script steps per path, sixteen per flow, and 8 KiB of UTF-8
source per step. Existing Vedic instruction, memory, deadline, CRUD, queue and
asynchronous-chain limits apply. Publication requires the Vedic service. A new
binary launched without that service rejects creation/approval for a scripted
workflow, so it cannot silently bypass the steps. Use a script-step-capable release
and the platform supervisor when operating workflows that contain scripts.

The migration is additive and does not enable scripts on old flow versions.
CI requires real Bhash/Vedic tests for ordering, conditions, permissions, immutable
versions, approval/creation rollback, durable completion/failure/retry and missing
runtime behavior. Browser authoring/execution, keyboard/form labels, axe scans and
responsive layouts run in all five existing browser projects before deployment.
