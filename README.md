# सेवा प्रवाह · Seva Flow

An independent ServiceNow-inspired workflow application. The HTTP server,
authentication, authorization, SQLite persistence, routing, approval rules and
audit history are implemented in **Bhash 0.33.0**, using Devanagari source.
The Hindi browser interface uses HTML/CSS and JavaScript for rendering and HTTP calls.
This is a working initial product, not a complete replica of ServiceNow.

## Included

- Incidents, problems, changes, service requests, HR, security, customer and procurement cases.
- Search, status/priority filters, CSV export, comments and immutable audit entries.
- Change/procurement approval gates enforced in Bhash; admin-only approval decisions.
- SQLite CMDB assets, directed dependencies and transitive impact views.
- Service catalog, built-in knowledge articles and documented routing rules.
- PBKDF2 password hashing, session rotation, CSRF and Origin validation, secure production cookies.

All signed-in users are service agents with access to all organizational cases.
The `reader` role can create and update cases; `admin` additionally manages assets,
dependencies and approvals. Do not use this release for segregated confidential HR
or customer records. There is no multi-tenant isolation or requester-only access.

## Build and run locally (PowerShell, JDK 17+)

```powershell
./scripts/build.ps1
$env:BHASH_INITIAL_PASSWORD = Read-Host 'Choose an admin password (12+ characters)' -MaskInput
java -jar build/seva.jar --db=data/seva.db --init-user=manoj --role=admin
Remove-Item Env:BHASH_INITIAL_PASSWORD
java -jar build/seva.jar --local=true --port=8087
```

Open http://127.0.0.1:8087 (use the exact address). No default account/password
exists. Repeat account provisioning with a new username and `--role=reader` to add
an agent. Passwords must stay out of command arguments and source control.

For Linux, run `bash scripts/build.sh`, then provision via an environment variable
and start the generated JAR. The compiler download is checked against the vendor's
SHA-256 file. Compiled output includes the Bhash and SQLite runtimes.

## Validation

```powershell
python tests/integration.py
node --check public/app.js
```

Integration checks run an isolated compiled Bhash server and exercise real HTTP,
authentication, CSRF, roles, all eight case types, approvals, invalid inputs,
comments, audit history, restart persistence and SQLite integrity.

## Deployment

Target: `itsm.bhashitva.org`, VPS `2.24.100.88` (Hostinger ID `1672358`).
The application is deployed at https://itsm.bhashitva.org. The initial username
is `manoj`; its generated password is in the ignored local `data/admin-access.txt`.
Do not include that file in deployment archives or share it publicly.
Deployment metadata and the pre-change gateway backup path are recorded in
`.hostinger/deployment.json`.
Inspect the existing gateway and container configuration before deploying.
`Dockerfile` builds Bhash from source. The root `compose.yaml` joins the existing
`bhash-playground_public` Docker network. The gateway is Caddy, despite the
Hostinger OS template description mentioning Traefik. Add the site block in
`deploy/Caddyfile.example` to `/opt/bhash/deploy/playground/Caddyfile`, validate it,
and reload Caddy. Do not start a second gateway on 80/443.
`deploy/seva-flow.service` is an alternative template for a non-Docker deployment.
Keep the application port private and terminate TLS at the existing gateway.

Persist `/data` as a Docker volume. Provision accounts by running the image once
with the same volume and `BHASH_INITIAL_PASSWORD` passed through the environment.
Sessions live in memory; restarting logs everyone out. Use SQLite's backup API
for live backups (copying only the database file in WAL mode is unsafe).

## Scope and limits

Automatic deployment from `main` is provided by the VPS timer described in
[`deploy/automatic/README.md`](deploy/automatic/README.md). It builds each new
revision, checks a candidate container and the live HTTPS endpoint, and restores
the previous image if deployment health checks fail.
The deployment timer is enabled: new commits on `main` are checked automatically
within approximately one minute, followed by build and health-check time.

This release provides fixed workflow rules, not a visual workflow editor.
It does not include generative AI, real monitoring/discovery, SSO/MFA, integrations,
attachments, outbound email, password recovery or enterprise tenant isolation.
Knowledge articles are bundled reference content. CMDB relationships are entered
manually. Lists return up to 2,000 cases/assets and 4,000 comments/audit items;
pagination and archival are future work. The synchronous HTTP server suits a small
team and needs proxy timeouts/rate limits for public deployment.

See `NOTICE` and `licenses/BHASH-APACHE-2.0.txt` for upstream attribution.
