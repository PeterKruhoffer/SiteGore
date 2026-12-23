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

Content, including uploaded media, lives in the `postgres_data` volume. `docker compose down -v` deletes it. Back it up with `docker compose exec postgres pg_dump -U sitegore sitegore`.

For an Internet-facing machine, put a TLS reverse proxy in front of ports 3000 and 3001. Allow request bodies of at least 10 MiB for media uploads; nginx defaults to 1 MB.

### What the image is

The image is about 45 MB: the two programs, the admin's CSS and scripts in `/app/assets`, glibc and CA certificates from Google's distroless base, and BusyBox for the health check. It runs as the unprivileged `nonroot` user (uid 65532) and checks `GET /health` on `$PORT` every 30 seconds. `/health` answers 200 only when the database answers.

The build installs Blood 0.0.19 with `scripts/install-blood`, which checks the release archive and Blood's installer against SHA-256 hashes kept in this repository, not against checksums downloaded beside them.

The machine that builds the image needs an x86-64 CPU with AVX2 (Intel Haswell, AMD Zen or newer) or an arm64 CPU, because the Blood compiler needs one. The programs in the image run on any x86-64 CPU: Blood builds for AVX2 by default, and such a program dies with "illegal instruction" on an older CPU, so the Dockerfile builds with `BLOOD_CPU=generic`. To build for AVX2 machines only:

```sh
docker build --build-arg BLOOD_CPU=x86-64-v3 .
```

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

Create both domains before the first deploy: the CMS's preview address and the site's media links use them. `railway up` uploads this checkout, so it deploys what you have, not a branch on GitHub. The admin password and API key are generated on the first apply; read them under the `sitegore` service's Variables. Sign in at the CMS domain as `admin`.

### Why the configuration looks like this

**`DATABASE_URL` is the private address with `?sslmode=disable`.** It reads `${{Postgres.DATABASE_URL}}?sslmode=disable`, which becomes `postgresql://postgres:…@postgres.railway.internal:5432/railway?sslmode=disable`. Railway's Postgres turns TLS on with a certificate from its own certificate authority. SiteGore's PostgreSQL client defaults to `sslmode=prefer`, upgrades to TLS when the server offers it, then refuses the certificate it cannot verify, and does not fall back to plain TCP. The private network already encrypts traffic between services with WireGuard, so TLS off on this hop loses nothing. Never use `DATABASE_PUBLIC_URL` with `sslmode=disable`.

**The project needs a Railway environment created after 2025-10-16.** SiteGore's PostgreSQL and HTTP libraries dial and listen on IPv4 only. In newer environments `*.railway.internal` resolves to IPv4 and IPv6; in older ones it resolves to IPv6 only, and the CMS then fails with "host resolved only to IPv6 addresses". A new project gets a new environment.

**Request headers stay under the CMS's limits, with less room than Railway allows.** The CMS accepts at most 32 header lines and 8 KiB of request head; one more line gets `431`. Railway's edge accepts up to 32 KB of headers and adds eight lines of its own, two more than the six its documentation names (`X-Real-IP`, `X-Forwarded-Proto`, `X-Forwarded-Host`, `X-Railway-Edge`, `X-Request-Start` and `X-Railway-Request-Id`): through the edge, a client can send 24 header lines including `Host`, and the 25th gets `431`. Chromium sends 20 header lines with an admin form post, so a request reaches the CMS with about 27. Turning on Railway tracing, a CDN in front, or large cookies on a shared domain can push a request over.

**The image builds for any x86-64 CPU.** Railway does not document the CPU models of its build and run machines, and a deploy may move between hosts. Its builders do run the AVX2 compiler. See [What the image is](#what-the-image-is).

**Railway's health check tries IPv6 first.** The CMS listens on IPv4 only, so the deploy log shows a refused connection to an `fd12:` address before the check passes. It passes once the CMS is listening; ignore that first line.

## Develop in an Amp orb

`.agents/setup` installs Clang, lld, Blood 0.0.19 and PostgreSQL 18, creates a `sitegore` role and database (password `sitegore`), and builds both programs. It takes about half a minute on a fresh orb and under a second when everything is there. `amp orb services ensure` then runs the CMS on port 3100 and the site on port 3200, each rebuilt on start, with portals once `/health` answers. The orb's database URL is `postgres://sitegore:sitegore@127.0.0.1:5432/sitegore?sslmode=disable`; `sslmode=disable` again because Debian's PostgreSQL serves a self-signed certificate.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request. One job installs the toolchain with `scripts/install-blood`, then runs `blood check`, `blood lint` on this repository's packages (its findings appear as annotations and do not fail the run yet), `blood test`, both builds, and `scripts/smoke` against the CMS it built and a PostgreSQL 18 service. Another job runs `docker compose up --build` and the same smoke test against the image Railway builds.
