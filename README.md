# सेवा प्रवाह · Seva Flow

An independent ServiceNow-inspired workflow application. The HTTP server,
authentication, authorization, SQLite persistence, routing, approval rules and
audit history are implemented in **Bhash 0.33.0**, using Devanagari source.
The Hindi browser interface uses HTML/CSS and JavaScript for rendering and HTTP calls.
This is a working initial product, not a complete replica of ServiceNow.

## Included

- Incidents, problems, changes, service requests, HR, security, customer and procurement cases.
- Search, status/priority filters, CSV export, comments and immutable audit entries.
- Change/procurement approval gates enforced in Bhash with explicit approval permissions.
- SQLite CMDB assets, directed dependencies and transitive impact views.
- Service catalog, built-in knowledge articles and documented routing rules.
- Administrator flow designer with conditional branches, sequential team approvals,
  visual previews, draft/publish/pause and immutable published versions.
- Administrator Vedic development center: client/server rules, transactional hooks,
  durable async jobs, typed table extensions/CRUD, and live stepping in isolated debuggers.
  See [the extension developer guide](docs/extensions.md) for examples and access rules.
- Vedic script steps in each flow path, placed at creation or between/after approvals,
  with synchronous rollback, durable async jobs and version-pinned ticket progress.
  See [workflow script steps](docs/workflow-scripts.md).
- PBKDF2 password hashing, session rotation, CSRF and Origin validation, secure production cookies.
- Devanagari account administration: create/edit users, role presets, permission grants,
  activation/deactivation, password resets and account audit history.

Ticket visibility is enforced on the server: regular users see tickets they created,
service roles see their own tickets plus tickets assigned to their team, and active
administrators see everything. Action permissions are checked in addition to this
record scope. User administration is reserved for administrators. This release
does not provide multiple isolated organizations in one database.

## Flow editor / प्रवाह संपादक

As an administrator, open **कार्यप्रवाह → ＋ नया प्रवाह**. Name the flow,
choose a ticket type and optional priority condition, select a service team,
and choose whether approval is required. Review the four-stage preview, then
choose **प्रारूप सहेजें** and **प्रकाशित करें** on its card. **रोकें** stops
applying it to new tickets; existing tickets retain their team, approval and history.

Draft edits do not change the currently published version. Publishing creates an
immutable snapshot; each matching ticket stores its flow/version and an audit entry.
Version history and administrator activity are available in the designer. Concurrent
edits are rejected and require a refresh. Two active flows cannot have identical
type/priority conditions. An exact priority match takes precedence over the same
type's all-priorities flow; only one flow executes per new ticket. The existing
rules apply if none matches. An administrator's explicit team selection on a ticket
overrides its final work team. Change and procurement approvals remain mandatory.

Use **＋ शर्त वाली शाखा जोड़ें** for ordered **यदि / अन्यथा यदि** paths.
Each branch tests equality of priority or department; department matching is literal,
case-sensitive and trims surrounding whitespace. The first matching branch wins;
**अन्यथा / मुख्य पथ** handles unmatched tickets. Configure each path's work team and
use **＋ स्वीकृति चरण जोड़ें** to add up to five sequential approvals. There are at
most eight conditional branches, plus the default path. Move branches and approval
steps up/down with the labeled buttons. The preview shows the resulting order.

Each step names its reviewing team; **काम सँभालने वाली टीम** uses that path's final
work team. While approval is pending, the ticket is assigned to the current review
team. Only an authorized member of that team (with `approvals.manage`) or an active
administrator can decide the current step. Approval permission is required for
administrators too. The server checks the submitted step
number to reject stale or out-of-order decisions. Approving advances exactly one
step; only the final approval releases work. Rejection stops the sequence and marks
later steps skipped. The ticket then returns to the work team. Existing creator/team
visibility rules apply at every handoff; previous reviewers lose access unless they
otherwise qualify. A person may decide multiple steps when authorized for each.

Published path selection and approval steps are snapshotted for each new ticket.
Editing, republishing, pausing or restarting does not change an in-flight sequence.
Ticket detail shows the selected branch and each step's reviewer, reason and status.
Pending workflow approval chains control team handoffs, so manual team changes are
blocked until the chain finishes. Administrator team selection at creation overrides
the final work team; explicitly selected review teams still apply. Change/procurement
must include at least one approval on every path. Existing single-approval tickets
continue through their original lifecycle, and old flow versions receive compatible
default paths through an additive migration.

Branching is an ordered decision list with sequential approvals, without nested
graphs, loops, parallel approvals, scripts, scheduled triggers or external actions.
Flow definitions and publication APIs require an active administrator role on the
server, even when a different role has account permissions. No custom flow is enabled
by the database migration.

## User management / उपयोगकर्ता प्रबंधन

Sign in as an administrator and open **उपयोगकर्ता प्रबंधन** in the sidebar.
Use **＋ नया उपयोगकर्ता** to choose a username, display name, initial password,
role, permissions and account status. Usernames are immutable and case-sensitive;
Devanagari usernames are supported. Accounts can be deactivated and reactivated;
historical records and account audit entries remain intact.

| Role | Default permissions |
| --- | --- |
| सामान्य उपयोगकर्ता / viewer | Create and read own tickets; comment on own tickets |
| सेवा प्रतिनिधि / agent | Read own/team tickets; update tickets assigned to own team |
| स्वीकृतिदाता / approver | Agent permissions plus decisions on own team's approvals |
| संपत्ति प्रबंधक / asset_manager | Agent permissions plus CMDB management |
| व्यवस्थापक / admin | All permissions, including account administration |

Select a role to apply its defaults, then adjust the permission checkboxes.
Administrators always retain all permissions. Changes to an account's profile,
role, permissions, active status or password revoke every session for that account.
An administrator cannot deactivate or demote their own account; at least one
active administrator must remain. Use **कूटशब्द बदलें** to set a new password
with at least 12 characters. Password values and hashes are never returned by
the account API or included in audit history. Deliver initial/reset passwords
through a private channel.

Existing `admin` accounts keep full access. Existing `reader` accounts migrate to
the agent preset. The migration adds tables and preserves existing password hashes,
cases and database compatibility. It does not restore permissions removed later.

## Record-level permissions / टिकट की पहुँच

The sidebar provides **मेरे टिकट** (`#my-tickets`) for tickets created by the
signed-in account across all workflows, and **टीम के टिकट** (`#team-tickets`)
for service roles' assigned team. Administrators can select a team in that view.
Regular users see only the personal shortcut; service accounts without a team
see guidance to contact an administrator. Each view includes total, active,
approval-pending and resolved counts, type/status/priority filters, search and
CSV export of the filtered rows. Counts describe the loaded view before filters.
These views narrow the records already authorized by the Bhash API; they do not
grant any additional access. The existing list-size limits below still apply.

In **उपयोगकर्ता प्रबंधन**, use **＋ नई टीम** to create a service team and
**संपादित करें → सेवा टीम** to assign each agent, approver or asset manager.
Existing accounts are not automatically assigned to a team. A service account
without a team can read its own tickets but cannot manage another team's tickets.
Changing team membership revokes the account's sessions; subsequent requests use
the current database membership, not client-supplied roles or team names.

New tickets are owned by the authenticated creator. Their initial team is routed
by type: security → सुरक्षा दल, employee services → मानव संसाधन, otherwise →
सेवा डेस्क. Administrators can select a team at intake or change **टिकट की सेवा टीम**
inside a ticket. Only administrators may move tickets between teams. The individual
assignee text is separate from the team and cannot expand access. Legacy assignment
labels are imported once as initial team names; administrators can review and
reassign those tickets without changing their ownership or history.

In **टीम के टिकट**, use **मुझे सौंपें** to take a ticket or select an active
team representative and click **सौंपें**. Eligible recipients have a service role
(agent, approver, asset manager or administrator), explicit membership in that
ticket's team, and `records.write` permission. Regular, inactive, unassigned and
read-only accounts are excluded. Agents receive only their team's minimal roster
(username, display name and team); administrators receive eligible members across
teams. Regular users receive no roster.
Assignment changes only the representative, never ticket ownership, team, status
or approval. Pending approval tickets can be allocated; closed tickets remain
immutable. The API validates current membership and the previous assignee, rejects
stale changes, and records successful changes in ticket history. Changing an
assignee through the detail update API uses the same recipient validation.
Unchanged legacy assignment labels remain usable when updating ticket status.

List responses, direct ticket requests, comments, approval details, audit history,
dashboard totals and CSV exports all use the same server-filtered ticket scope.
Hidden ticket IDs return the same 404 response as nonexistent tickets. Ticket
status/assignee changes and approval decisions require an administrator or a
matching service-team membership, plus the relevant action permission. Owning a
ticket permits reading and, with `records.write`, commenting; ownership alone does
not permit status changes, reassignment or self-approval. A permission grant cannot
turn a regular account into an agent or bypass team boundaries.

Existing permission selections are preserved, including read-only regular accounts.
Selecting the regular-user role now defaults to ticket creation/comment permission.
CMDB assets and team names remain shared reference data; ticket contents are scoped.

## Build and run locally (PowerShell, JDK 17+, Rust and Python 3.11+)

```powershell
./scripts/build.ps1
$env:BHASH_INITIAL_PASSWORD = Read-Host 'Choose an admin password (12+ characters)' -MaskInput
java -jar build/seva.jar --db=data/seva.db --init-user=developer --role=admin
Remove-Item Env:BHASH_INITIAL_PASSWORD
python -m pip install -r extensions/requirements.txt
$env:SEVA_TEST_JAR = 'build/seva.jar'
python scripts/start_platform.py --local=true --port=8087
```

Open http://127.0.0.1:8087 (use the exact address). No default account/password
exists. Repeat account provisioning with a new username and `--role=reader` to add
an agent. Passwords must stay out of command arguments and source control.

For Linux, run `bash scripts/build.sh`, then provision via an environment variable
install `extensions/requirements.txt` and start `scripts/start_platform.py` with
`SEVA_TEST_JAR=build/seva.jar` (see the extension guide). The compiler download is checked against the vendor's
SHA-256 file. Compiled output includes the Bhash and SQLite runtimes.

## Validation

### Automated browser checks

`Browser and accessibility tests` is a required dependency of **CI passed** on PRs and
`main`, so a browser failure prevents merging and production deployment. The
locked Playwright dependency runs desktop Chromium, Firefox and WebKit, plus
Pixel 7 Chrome and iPhone 13 Safari emulation, against the compiled Bhash application.
Each project uses its own disposable SQLite database and loopback server/ready
port pair (8765/8766 through 8773/8774). Production URLs,
accounts and credentials are not used; the server is never reused between runs.

```sh
bash scripts/build.sh
npm ci --ignore-scripts
npx playwright install --with-deps chromium firefox webkit
npm run test:browser
```

On Windows, use `scripts/build.ps1` and `npx playwright install chromium firefox webkit`.
Use `npm run test:browser -- --project=firefox` (or another configured project name)
to run just one project. `SEVA_TEST_JAR` can select an existing compiled JAR.
The selected projects' fixture ports must be
available. Browser tests cover invalid/inactive login, logout and session revocation,
regular/agent/admin access, personal and team queues, search and filters,
read-only/unassigned agents, self/teammate assignment, persisted history, pending
approvals, closed tickets, cross-team rejection and concurrent assignment conflicts.
Tests run with one worker and no automatic retries. Every test starts a fresh
browser context; mutation scenarios use separate fixture tickets.
The nine workflow scenarios run in all five projects. Three additional mobile
checks cover portrait login, horizontal navigation, page overflow, responsive
filters, inline assignment, ticket dialogs and landscape resizing: 51 workflow/layout checks.
Five accessibility scenarios, the flow-designer lifecycle, two branch/approval
scenarios, and five language scenarios run in each project as well: 141 checks
in total.
Mobile devices are emulated; these runs do not replace physical-device QA.
CI runs one project per matrix job with `fail-fast: false`, so every result is
reported. The existing **CI passed** gate requires the entire matrix to succeed.
Responsive scenarios use separate fixture identities to avoid adding login traffic
to the workflow scenarios' accounts; authentication rate limiting remains enabled.

Accessibility checks combine strict axe-core scans using WCAG 2 A/AA, 2.1 A/AA,
and 2.2 AA tags with real keyboard interactions. They check Hindi document language,
form names, required-field focus, Tab/Shift+Tab order, keyboard login/navigation,
the skip link, visible focus, all five modal dialogs, focus containment,
Escape/Cancel dismissal, return to the opener, and inline-assignment focus after
refresh. Scans cover login, personal tickets, the team queue, user administration,
and record/user/password/team dialogs. The flow-designer scenario also scans its empty view, editor and published view and checks dialog keyboard focus. No rules or page regions are exempted.
Run just these checks with `npm run test:accessibility -- --project=chromium`.
Dedicated fixture identities keep authentication throttling enabled. Automated
checks do not certify complete WCAG compliance; screen-reader testing and manual
accessibility reviews remain necessary.

GitHub saves the HTML report, full axe JSON results, server log, and failure-only screenshots/traces as
the `browser-results-<project>` artifacts for seven days. Reports are also available locally
under `test-results/browser-report/` with `npm run test:browser:report`. These
artifacts contain only the disposable test accounts and records. Database files,
browser output and `node_modules` are excluded from Git and Docker build contexts.

### Display languages

Hindi is the default display language. The language dropdown on both sign-in and
the workspace also offers English, Bengali, Marathi, Gujarati, Odia, Tamil,
Telugu, Malayalam, and Kannada, using their native names. The last selection is
stored in this browser's `localStorage` under `seva-pravah.language` and restored
on return, including after sign-out. It is a browser preference, not an account
setting. If browser storage is unavailable, switching still works for the current
page. Invalid saved values fall back to Hindi.

Navigation, forms, dialogs, built-in help, status labels, dates, counters, and
known validation messages follow the selection. Ticket content, comments, audit
entries, account/team names, saved flow names, and other entered data retain their
original language. Switching preserves the current view, ticket filters, and
pending inline assignee selection. Permissions and stored API enum values do not
depend on the display language.

Translations are bundled with the app; there is no runtime translation service.
Hindi messages are the source keys. Edit `public/locales/<language>.json`, then
run `node scripts/build-locales.cjs` to regenerate `public/locales.js`. The other
Indian-language catalogs began as machine-assisted translations, with core
navigation and action terminology reviewed for consistency; native-speaker
editorial improvements can be made directly in these files.

`npm run check:languages` checks all nine translated catalogs for exact message
coverage, template placeholders, unexpected markup, and a current generated
bundle, then tests safe interpolation and preservation of user content.
`npm run test:languages -- --project=chromium` runs the language browser scenarios.
CI requires these checks and the language scenarios on all five existing browser
projects before deployment. The full browser matrix now contains 156 scenarios,
including returning-session persistence, unavailable storage, keyboard selection,
translated dialog accessibility, original ticket content, role restrictions, and
team assignment after switching languages. All ten languages are also checked
at a 320-pixel viewport so long Indic words cannot widen the login grid.

### API and deployment checks

```powershell
python tests/integration.py
python tests/users.py
python tests/record_access.py
python -m unittest discover -s tests -p assignment.py
node --check public/app.js
node --check public/users.js
```

Integration checks run an isolated compiled Bhash server and exercise real HTTP,
authentication, CSRF, roles, all eight case types, approvals, invalid inputs,
comments, audit history, restart persistence and SQLite integrity.
Account tests also verify per-permission API access, Unicode usernames, duplicate
and invalid inputs, session revocation, password reset, deactivation, administrator
lockout protection and migration persistence.
Record-access tests attempt cross-owner/team reads, writes, comments and approvals,
forged ownership/team values, assignee-based bypasses, team transfers and membership
changes, and verify filtering of all ticket-related collections after restart.

## Deployment

The application is deployed at https://itsm.bhashitva.org.
Keep infrastructure identifiers, administrator credentials and backup locations
in private deployment records. Exclude credential files from deployment archives
and source control.
Inspect the existing gateway and container configuration before deploying.
`Dockerfile` builds Bhash and the Vedic runtime from source. The root `compose.yaml`
joins the configured external Docker network. Add the site block in
`deploy/Caddyfile.example` to the existing gateway's Caddy configuration, validate
it, and reload Caddy. Do not start a second gateway on 80/443.
`deploy/seva-flow.service` is an alternative template for a non-Docker deployment.
Keep the application port private and terminate TLS at the existing gateway.

Persist `/data` as a Docker volume. Provision accounts by running the image once
with the same volume and `BHASH_INITIAL_PASSWORD` passed through the environment.
Sessions live in memory; restarting logs everyone out. Use SQLite's backup API
for live backups (copying only the database file in WAL mode is unsafe).

## Scope and limits

CI-gated deployment from merged PRs to `main` is provided by GitHub Actions and the VPS timer described in
[`deploy/automatic/README.md`](deploy/automatic/README.md). It builds each new
revision only after its merged-PR and exact-revision CI checks pass, checks a candidate container and the live HTTPS endpoint, and restores
the previous image if deployment health checks fail.
The deployment timer is enabled: new commits on `main` are checked automatically
within approximately one minute, followed by build and health-check time.

Administrators can create and publish workflows in the flow editor, with conditional
branches, sequential approval steps, team routing, version history, and previews.
It does not include generative AI, real monitoring/discovery, SSO/MFA, integrations,
attachments, outbound email, password recovery or enterprise tenant isolation.
Knowledge articles are bundled reference content. CMDB relationships are entered
manually. Lists return up to 2,000 cases/assets and 4,000 comments/audit items;
pagination and archival are future work. Serialized business handlers with bounded asynchronous socket admission suit a small
team and needs proxy timeouts/rate limits for public deployment.

See `NOTICE` and `licenses/BHASH-APACHE-2.0.txt` for upstream attribution.

The flow editor also includes an isolated Vedic step debugger with sample ticket JSON,
breakpoints, variable/stack inspection, step/over/out/continue and discarded database
effects. See [workflow step debugging](docs/workflow-scripts.md#test-a-draft-step-before-publishing).

Administrators can also simulate the entire unsaved workflow: first-match branches,
ordered approvals, shared Vedic step data and separately scheduled background steps.
All simulated transitions and side effects stay in memory. See
[whole-workflow simulation](docs/workflow-scripts.md#simulate-the-entire-draft-workflow).

All workflow publications now require saved simulation cases to pass fresh server-side
replay. Administrators can capture examples, edit expected outcomes and replay suites
from the Devanagari editor. See [saved cases and the publication gate](docs/workflow-scripts.md#save-replay-and-require-simulation-cases-before-publishing).
