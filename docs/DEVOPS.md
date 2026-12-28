# DevOps: planning, pipeline and release

```
Jira item BID-12 ──> branch / pull request "BID-12 ..." ──> CI checks ──> merge to main
      ▲ In Progress when the PR opens                                        │
      │                                          server + client + research tests
      │                                                                      │
      │                                       build images ─> start full system ─> smoke test
      │                                                                      │
      └── Done when main passes (comment if it fails) <── publish images to GHCR
                                                                             │
                                                    approval ─> release branch ─> Vercel
```

| Stage | Tool | Where |
|---|---|---|
| Plan | Jira (Scrum) | `jira/backlog.json`, `jira/jira.mjs` |
| Link pull requests to Jira | GitHub Actions | `.github/workflows/jira.yml` |
| Build, test, dependency audit | GitHub Actions | `.github/workflows/ci.yml` |
| Package | Docker, Docker Compose | `server/Dockerfile`, `client/Dockerfile`, `docker-compose.yml` |
| Verify | Smoke test over HTTP | `scripts/smoke.mjs` |
| Publish | GitHub Container Registry | `ghcr.io/raheel-techz-life/agile-api`, `agile-web`, tagged with the commit |
| Release | GitHub environment approval, Vercel | `release` job |
| Updates | Dependabot | `.github/dependabot.yml` |

GitHub Actions does the work the original design gave to Jenkins. The server and database are packaged and published but **not deployed** anywhere; Vercel hosts only the web interface with its browser demo.

## Set up Jira (once)
1. In Jira Cloud (the free plan is enough) create a **Scrum** project with the key `BID`.
2. Create an API token (the plain "Create API token" kind) at https://id.atlassian.com/manage-profile/security/api-tokens.
3. Create `.env.jira` in the repository root. Git ignores it.
   ```
   JIRA_BASE_URL=https://your-site.atlassian.net
   JIRA_EMAIL=the email you use for Jira
   JIRA_API_TOKEN=the token
   JIRA_PROJECT_KEY=BID
   ```
4. Create the backlog: `node --env-file=.env.jira jira/jira.mjs seed`. This makes 8 epics, 23 stories and 3 sprints. Running it again does not create duplicates. Add `--dry-run` to only list them.
5. In GitHub, under Settings > Secrets and variables > Actions, add the secrets `JIRA_BASE_URL`, `JIRA_EMAIL` and `JIRA_API_TOKEN`. If the key is not `BID`, also add the variable `JIRA_PROJECT_KEY`.

Work finished before Jira existed is entered as Done with its commit as evidence and left out of the sprints. The sprints hold only unfinished work and are not started, so burndown and velocity will show what really happens. Start Sprint 1 from the backlog page.

Without the secrets the pipeline still runs; it only skips updating Jira.

## Daily work
1. Take an item from the sprint, e.g. `BID-12`, and create a branch: `git switch -c BID-12-browser-tests`.
2. Open a pull request with the key in its title. The `jira-key` check fails without one. The item moves to In Progress.
3. Merge when the checks pass. When the pipeline passes on `main`, the item moves to Done; if it fails, the item gets a comment and stays put.

Any commit on `main` that names a key completes that item, so name a key only in the change that finishes it.

In Settings > Branches, protect `main`: require a pull request and the checks `jira-key`, `server`, `client`, `research` and `package`.

## Run the full system in Docker
Needs Docker. In PowerShell:
```powershell
$env:JWT_SECRET = -join ((1..64) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
docker compose up --build --wait
node scripts/smoke.mjs
```
The site is at http://localhost:8080. The smoke test adds two users and one auction. `docker compose down` stops it; adding `--volumes` also deletes the database.

To run published images instead of building, set `IMAGE_PREFIX=ghcr.io/raheel-techz-life/agile` and `IMAGE_TAG` to a commit, then `docker compose up --no-build --wait`.

On a real host, put HTTPS in front and set `CLIENT_ORIGIN` to the public address: the session cookie is `Secure`, so sign-in over plain HTTP works only on localhost. The bundled nginx uses the address that connects to it as the client address for rate limiting, so behind another proxy that needs adjusting.

## Turn on gated releases (once)
Vercel publishes every push to `main` at once, whether or not the tests pass. To change that, in this order:
1. GitHub > Settings > Environments: create `production` and add yourself as a required reviewer.
2. Create the branch: `git push origin main:release`.
3. Vercel > project settings > Environments > Production: change the branch to `release`. Pushes to `main` then become previews.
4. GitHub > Settings > Secrets and variables > Actions > Variables: add `ENABLE_RELEASE` = `true`.

**Rollback:** use Instant Rollback in Vercel, then revert the bad change on `main` through a pull request. For the Docker system, start it with the previous commit as `IMAGE_TAG`.
