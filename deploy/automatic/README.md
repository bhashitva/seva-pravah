# Automatic deployment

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

This deploys the latest `main` revision present when polling runs. Very rapid pushes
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

The installer copies the runner, service and timer outside the checkout. Future
changes to these installer files require an explicit reinstall; ordinary application
changes deploy automatically. The runtime Compose configuration is fixed at
`/opt/seva-flow/compose.autodeploy.yaml`, so repository changes cannot accidentally
rename the persistent volume or proxy network. Release sources and images are
retained for rollback; review disk usage periodically and remove only releases
that are no longer needed.
