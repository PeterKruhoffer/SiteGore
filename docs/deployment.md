# Deployment and operations

SiteGore is two programs and a PostgreSQL database. The CMS (`sitegore`) serves the admin and the headless API; the example site (`site`) reads published content from the CMS. One Docker image holds both: it starts the CMS by default and the site with the command `site`.

## Run it on a Linux machine

With Docker Engine and Compose on Linux (or OrbStack on macOS), from a checkout:

```sh
docker compose up --build
```

This builds the image, starts PostgreSQL 18, the CMS on `http://localhost:3000` and the example site on `http://localhost:3001`. The CMS creates its tables and starter content on first start. Every port listens on 127.0.0.1 only, and PostgreSQL publishes none.

The defaults in `compose.yaml` suit a machine of your own. Before anyone else can reach it, put real values in an untracked `.env` next to `compose.yaml`:

| Variable | What it is |
| --- | --- |
| `POSTGRES_PASSWORD` | The database password. Use a URL-safe one, such as `openssl rand -hex 32`, because it goes into `DATABASE_URL`. |
| `SITEGORE_ADMIN_PASSWORD` | Creates the first administrator, called `admin`. 10 characters or more. |
| `SITEGORE_API_KEY` | The headless API key the site uses. 24 characters or more. |
| `SITEGORE_CMS_URL`, `SITEGORE_SITE_URL` | The addresses browsers use for the CMS and the site, when not localhost. |
| `SITEGORE_DEMO` | `true` (the default here) for demo content. |
| `SITEGORE_WORKERS` | How many CMS worker processes answer requests. 4 by default. See [Workers](#workers). |

Content, including uploaded media, lives in the `postgres_data` volume. `docker compose down -v` deletes it. Back it up with `docker compose exec postgres pg_dump -U sitegore sitegore`.

For an Internet-facing machine, put a TLS reverse proxy in front of ports 3000 and 3001. Allow request bodies of at least 10 MiB for media uploads; nginx defaults to 1 MB.

### What the image is

The image is about 45 MB: the two programs, the admin's CSS and scripts in `/app/assets`, glibc and CA certificates from Google's distroless base, and BusyBox for the health check. It runs as the unprivileged `nonroot` user (uid 65532) and checks `GET /health` on `$PORT` every 30 seconds. `/health` answers 200 only when the database answers.

The build installs Blood 0.0.19 with `scripts/install-blood`, which checks the release archive and Blood's installer against SHA-256 hashes kept in this repository, not against checksums downloaded beside them.

The machine that builds the image needs an x86-64 CPU with AVX2 (Intel Haswell, AMD Zen or newer) or an arm64 CPU, because the Blood compiler needs one. The programs in the image run on any x86-64 CPU: Blood builds for AVX2 by default, and such a program dies with "illegal instruction" on an older CPU, so the Dockerfile builds with `BLOOD_CPU=generic`. To build for AVX2 machines only:

```sh
docker build --build-arg BLOOD_CPU=x86-64-v3 .
```

### Workers

A runtime error in Blood (exit code 101) ends the process it happens in. So the CMS's first process starts `SITEGORE_WORKERS` worker processes, 4 by default, that share one port, and starts a worker again as soon as it stops. A bug in one request then fails only the requests that worker holds; the others keep their connections, and uploads and downloads in progress on them finish. The log shows the error and its source line, then `SiteGore worker 0 stopped with a runtime error (exit code 101)…`. A worker that stops within 10 seconds of starting waits 1 second before it starts again, then 2, 4 and up to 30, so a database that is down does not start workers in a tight loop.

Only worker 0 publishes and unpublishes on schedule and sends webhooks, so they happen once. Each worker keeps its own copy of the headless API's answers and sees a change in PostgreSQL within 2 ms. A worker uses about 6 MB of memory when idle and up to 4 database connections, and worker 0 up to 4 more for its background work. On `SIGTERM` the CMS asks every worker to finish the requests it holds and waits up to 10 seconds.

Each worker answers requests on one thread, and stores and reads media files on two more, so a 10 MB upload or download does not hold up the requests it answers meanwhile. Writing a 10 MB file to PostgreSQL takes about 150 ms, and reading one about 50 ms; on the request thread, every other request on that worker waited that long. The file threads share the worker's 4 database connections. Handing requests to them uses Blood's slightly slower server loop, which costs about 2% of cached read throughput at 4 workers.

More workers than CPU cores gain nothing. Set `SITEGORE_WORKERS=1` on a machine with one core.

## Sign in through a provider

Members can also sign in through an OpenID Connect provider, such as Google Workspace, Microsoft Entra or Keycloak. Without these settings nothing changes. With them, the sign-in page gets a button, and signing in with a password keeps working.

| Variable | What it is |
| --- | --- |
| `SITEGORE_OIDC_ISSUER` | The provider's issuer, an `https://` address. Google: `https://accounts.google.com`. Entra: `https://login.microsoftonline.com/<tenant id>/v2.0`. Keycloak: `https://<host>/realms/<realm>`. |
| `SITEGORE_OIDC_CLIENT_ID`, `SITEGORE_OIDC_CLIENT_SECRET` | The app you register at the provider, a confidential web app. |
| `SITEGORE_OIDC_LABEL` | The button says "Sign in with" this, such as `Google`. |

Register `https://<your CMS>/admin/sign-in/oidc/callback` as the app's redirect address, exactly. The CMS asks for `openid email profile`.

Only members can sign in this way. An administrator gives a member an email address on their page under Members. The first time someone signs in, the provider's account is linked to the member with that address, but only when the provider says it has verified the address (`email_verified`, or `xms_edov` from Entra, which you add as an optional claim). After that the account signs in as that member whatever its address becomes, and no other account can link to the member. Giving the member a new address unlinks the account.

The sign-in uses the authorization code flow with PKCE, `state` and `nonce`. The state is also kept in a cookie, so a sign-in started in one browser cannot be finished in another, and each one can be finished once, within ten minutes. The ID token comes straight from the provider over TLS, and the CMS still checks its RS256 or ES256 signature against the provider's published keys, its issuer, audience, expiry and nonce. The CMS reads the provider's settings and keys at each sign-in, so a provider that changes its keys needs no restart. A sign-in waits for the provider on the threads that store files, not on the thread that answers other requests.

## Deploy to Railway

`.railway/railway.ts` declares three things in a Railway project: a `Postgres` database (Railway's `postgres-ssl:18`), the `sitegore` CMS service and the `site` service. Both services build the root `Dockerfile`; the site's start command is `site`. Both listen on port 8080 and use `/health` as Railway's health check.

Steps, with the Railway CLI 5.42.1 or newer and Node 22 or newer:

```sh
railway login
railway init --name SiteGore        # or `railway link` to an existing SiteGore project
npm ci --prefix .railway
railway config plan                 # review: 1 database and 2 services to add
railway config apply
railway domain --service sitegore --port 8080
railway domain --service site --port 8080
railway up --service sitegore --ci
railway up --service site --ci
```

Create both domains before the first deploy: the CMS's preview address and the site's media links use them. `railway up` uploads this checkout, so it deploys what you have, not a branch on GitHub. The admin password and API key are generated on the first apply; read them in the Railway dashboard under the `sitegore` service's Variables (`SITEGORE_ADMIN_PASSWORD`), or with `railway variables --service sitegore`. Sign in at the CMS domain as `admin`. The editor's preview loads the site's `/preview` from the site's own domain, and follows typing.

### Why the configuration looks like this

**`DATABASE_URL` is the private address with `?sslmode=disable`.** It reads `${{Postgres.DATABASE_URL}}?sslmode=disable`, which becomes `postgresql://postgres:…@postgres.railway.internal:5432/railway?sslmode=disable`. Railway's Postgres turns TLS on with a certificate from its own certificate authority. SiteGore's PostgreSQL client defaults to `sslmode=prefer`, upgrades to TLS when the server offers it, then refuses the certificate it cannot verify, and does not fall back to plain TCP. The private network already encrypts traffic between services with WireGuard, so TLS off on this hop loses nothing. Never use `DATABASE_PUBLIC_URL` with `sslmode=disable`.

**The project needs a Railway environment created after 2025-10-16.** SiteGore's PostgreSQL and HTTP libraries dial and listen on IPv4 only. In newer environments `*.railway.internal` resolves to IPv4 and IPv6; in older ones it resolves to IPv6 only, and the CMS then fails with "host resolved only to IPv6 addresses". A new project gets a new environment.

**Requests may carry up to 100 header lines and 32 KiB of head.** Blood 0.0.19's HTTP server allows 32 lines and 8 KiB, with no setting to raise either, and Railway's edge adds eight lines of its own, two more than the six its documentation names (`X-Real-IP`, `X-Forwarded-Proto`, `X-Forwarded-Host`, `X-Railway-Edge`, `X-Request-Start` and `X-Railway-Request-Id`). That left a browser 24 lines: the editor's autosave got `431` with 8 extra headers, and the sign-in form with 7. So SiteGore builds with a copy of Blood's `pkg/http` in `vendor/http` with those two numbers raised; `vendor/http/PATCHES.md` says what changed and how to drop the copy. Railway's edge itself accepts up to 32 KB of headers, so the edge, not the CMS, now refuses first.

**The image builds for any x86-64 CPU.** Railway does not document the CPU models of its build and run machines, and a deploy may move between hosts. Its builders do run the AVX2 compiler. See [What the image is](#what-the-image-is).

**Railway's health check tries IPv6 first.** The CMS listens on IPv4 only, so the deploy log shows a refused connection to an `fd12:` address before the check passes. It passes once the CMS is listening; ignore that first line.

## Develop in an Amp orb

`.agents/setup` installs Clang, lld, Blood 0.0.19 and PostgreSQL 18, creates a `sitegore` role and database (password `sitegore`), and builds both programs. It takes about half a minute on a fresh orb and under a second when everything is there. `amp orb services ensure` then runs the CMS on port 3100 and the site on port 3200, each rebuilt on start, behind `scripts/orb-gateway.mjs` on port 3000. The gateway gives both one portal address, because Amp portals cannot frame each other and the editor's preview frames the site. The orb's database URL is `postgres://sitegore:sitegore@127.0.0.1:5432/sitegore?sslmode=disable`; `sslmode=disable` again because Debian's PostgreSQL serves a self-signed certificate.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request. One job installs the toolchain with `scripts/install-blood`, then runs `blood check`, `blood lint` on this repository's packages (its findings appear as annotations and do not fail the run yet), `blood test`, both builds, and `scripts/smoke` against the CMS it built and a PostgreSQL 18 service. Another job runs `docker compose up --build` and the same smoke test against the image Railway builds.
