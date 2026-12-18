# CI-gated automatic deployment

GitHub Actions runs `.github/workflows/ci.yml` on every PR targeting `main` and
on every push to `main`. **CI passed** requires source checks, deployment-gate
and rollback tests, Bhash compilation and authenticated HTTP integration tests,
and a production Docker build with health/revision checks. Chromium, Firefox,
WebKit, Android Chrome emulation and iPhone Safari emulation browser tests
also exercise login, roles, personal/team queues and ticket assignment against an
isolated real Bhash server per project. Mobile projects also check portrait and
landscape layouts, navigation, filters and dialog/assignment controls. Every project
also runs axe-core WCAG scans and keyboard/label/dialog-focus checks. The entire
browser/accessibility matrix is a required dependency of **CI passed**; any failure blocks both
merge and deployment. Reports and failure traces are saved as separate
`browser-results-<project>` Actions artifacts. Configure `main` branch
protection to require a PR and the **CI passed** check, with the branch up to date.
No production credentials are available to PR jobs. Actions are pinned by SHA.

After merge, the resulting `main` commit runs CI again. The VPS polls as below,
but `ci_gate.py` now requires all of the following before building or replacing
anything: the exact current `main` SHA, a merged PR targeting this repository's
`main` whose merge commit is that SHA, and the latest successful `push` run of
`.github/workflows/ci.yml` for that exact SHA. API errors, rate limits, missing,
cancelled, skipped, pending and failed runs all block deployment. Direct pushes
without a merged PR are not deployed. Standard merge commits and squash merges
work; do not force-push or manually recreate merge commits.

`.github/workflows/deploy.yml` observes successful main CI and verifies the gate,
then waits for HTTPS `/version` to equal the exact merged SHA, checks `/health`
and application content, and reports the result in the GitHub **production**
environment. Deployment is a pull-based pipeline: no inbound webhook, SSH secret
or permanent GitHub deployment key is needed. Public GitHub metadata is read by
the VPS without authentication; GitHub API unavailability delays deployment.

The verifier logs the failing endpoint and underlying network/TLS error, the
observed revision while waiting, and an exact `VERIFIED <SHA>` result on success.
It bounds HTTP attempts by the remaining verification deadline and requires all
health/content checks even when Python optimization is enabled. TLS certificate
validation remains enabled.

Public HTTPS verification uses `windows-2025` with Bash and Python. GitHub's
standard Linux pool can schedule jobs on AWS or Azure; repeated probes from AWS
workers timed out connecting to the VPS while Azure workers succeeded. The
read-only verifier uses the Azure-hosted Windows pool to avoid that failing
network path. Application builds and all required browser/API tests stay on
Linux. Exact-main, merged-PR, CI and HTTPS health/content checks are unchanged.
See [GitHub's cloud-host documentation](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners).

For network failures, run **Deployment network diagnostics** in Actions (Windows
by default; Ubuntu can be selected for comparison), or
`python3 scripts/diagnose_release.py` from the failing network. It compares DNS,
TCP ports 80/443, certificate-validated TLS, urllib and IPv4 curl without secrets.
The same diagnostic runs on PRs that change release scripts or deployment
workflows. If DNS works but TCP times out, inspect VPS network controls; on
Hostinger, verify that the assigned firewall's existing HTTP/HTTPS accept rules
are synchronized with the VPS. Recheck connectivity from a GitHub runner after
synchronization. Retries alone cannot repair dropped TCP connections.

Newer main commits supersede older pending ones. A superseded run can report a
deployment failure rather than deploying old code over a newer release. Investigate
failed production jobs and VPS logs; a green CI alone is not a successful deploy.

The VPS checks the public `bhashitva/seva-pravah` repository's `main` branch every
60 seconds after the previous check finishes. No GitHub secret, webhook endpoint,
or permanent deployment SSH key is required. The timer starts automatically on boot.

Each new Git commit is archived into an isolated release directory and built into
`seva-pravah:<commit SHA>`. A temporary container with a separate empty database
must pass its health check before the production service is replaced. The production
database remains in `seva-flow_seva-data`; the Caddy route and other services are
not changed by deployments. Successful deployment requires both the private health
endpoint and the public HTTPS health endpoint to respond with `ok`.

If the build or candidate check fails, the running release stays in place. If
production checks fail after replacement, the previous image is restored. A failed
revision is not retried every minute; push a fix or explicitly retry it. Image
rollback does not undo database migrations. Changes requiring incompatible schema
migrations need a separate migration and backup plan before merging to `main`.

This deploys the latest eligible `main` revision present when polling runs. Very rapid pushes
can be coalesced into one deployment. Replacement briefly interrupts service and
resets in-memory sessions. Keep `main` restricted to trusted maintainers: Dockerfile
and application changes in this branch are code executed on the VPS.

Install once on the existing VPS, as root:

```sh
bash deploy/automatic/install.sh
```

Operations:

```sh
systemctl status seva-pravah-deploy.timer
journalctl -u seva-pravah-deploy.service -n 100 --no-pager
cat /var/lib/seva-pravah-deploy/current-revision
systemctl start seva-pravah-deploy.service
/usr/local/libexec/seva-pravah-deploy --retry
systemctl disable --now seva-pravah-deploy.timer
```

The installer copies the runner, CI gate, service and timer outside the checkout. Future
changes to these installer files require an explicit reinstall; ordinary application
changes deploy automatically. The runtime Compose configuration is fixed at
`/opt/seva-flow/compose.autodeploy.yaml`, so repository changes cannot accidentally
rename the persistent volume or proxy network. Release sources and images are
retained for rollback; review disk usage periodically and remove only releases
that are no longer needed.
