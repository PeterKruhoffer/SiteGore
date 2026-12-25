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
| `SITEGORE_API_KEY` | The headless API key the site uses. 24 characters or more. With [several sites](../README.md#several-sites), this is the first one's; make the others' in the admin. |
| `SITEGORE_CMS_URL`, `SITEGORE_SITE_URL` | The addresses browsers use for the CMS and the site, when not localhost. |
| `SITEGORE_DEMO` | `true` (the default here) for demo content. It goes only into a site nobody has worked on yet. |
| `SITEGORE_WORKERS` | How many CMS worker processes answer requests. 4 by default. See [Workers](#workers). |
| `SITEGORE_MEDIA_STORE`, `AWS_*` and `AZURE_*` | Where uploaded files go. Unset keeps them in PostgreSQL. See [Media storage](#media-storage). |
| `SITEGORE_SMTP_*` and `SITEGORE_MAIL_FROM` | The mail server for email about reviews. Unset sends none. See [Email about reviews](#email-about-reviews). |

Content, including uploaded media, lives in the `postgres_data` volume. With `SITEGORE_MEDIA_STORE=file:///app/media`, uploaded media lives in the `media_data` volume instead. `docker compose down -v` deletes both. Back it up with `docker compose exec -T postgres pg_dump -U sitegore sitegore > sitegore.sql`. To restore, load the file into an empty database with `psql -v ON_ERROR_STOP=1 -f sitegore.sql`, then start the CMS on it. An export from the admin is no backup: it holds drafts, not what is live, history, schedules, members or settings.

For an Internet-facing machine, put a TLS reverse proxy in front of ports 3000 and 3001. Allow request bodies of at least 10 MiB for media uploads; nginx defaults to 1 MB.

### Before you add a second site

**Back up the database before you add a second site.** Versions of SiteGore from before [several sites](../README.md#several-sites) can start on a database that has them, but do not know about sites: they mix the sites' content, and any API key reads all of it. So once there is a second site, do not run an older version on that database.

To go back, stop the CMS, restore the backup from before the second site into an empty database, and start the older version on that. A version from before several sites can publish only on a backup from before [that upgrade](#upgrades). Everything done since the backup is missing there, so keep the newer database too. With files outside PostgreSQL, back up the [media store](#media-storage) at the same time.

### What the image is

The image is about 45 MB: the two programs, the admin's CSS and scripts in `/app/assets`, glibc and CA certificates from Google's distroless base, and BusyBox for the health check. It runs as the unprivileged `nonroot` user (uid 65532) and checks `GET /health` on `$PORT` every 30 seconds. `/health` answers 200 only when the database answers.

The build installs Blood 0.0.22 with `scripts/install-blood`, which checks the release archive and Blood's installer against SHA-256 hashes kept in this repository, not against checksums downloaded beside them.

The machine that builds the image needs an x86-64 CPU with AVX2 (Intel Haswell, AMD Zen or newer) or an arm64 CPU, because the Blood compiler needs one. The programs in the image run on any x86-64 CPU: Blood builds for AVX2 by default, and such a program dies with "illegal instruction" on an older CPU, so the Dockerfile builds with `BLOOD_CPU=generic`. To build for AVX2 machines only:

```sh
docker build --build-arg BLOOD_CPU=x86-64-v3 .
```

### Upgrades

The new version upgrades the database when it starts, in transactions, so an upgrade that is cut off changes nothing and runs again at the next start. A host that starts the new version before it stops the old one, as Railway does, has the old one answer visitors meanwhile.

When the upgrade brings several sites (database version 18), the old version still reads, edits and saves drafts on the upgraded database, but it cannot publish, take a page offline or run a schedule. Each fails and changes nothing, and what was due happens as soon as the new version runs. So **back up the database before this upgrade**: when the new version does not start and you have to stay on the old one, restore that backup to publish again.

### Workers

A runtime error in Blood (exit code 101) ends the process it happens in. So the CMS's first process starts `SITEGORE_WORKERS` worker processes, 4 by default, that share one port, and starts a worker again as soon as it stops. A bug in one request then fails only the requests that worker holds; the others keep their connections, and uploads and downloads in progress on them finish. The log shows the error and its source line, then `SiteGore worker 0 stopped with a runtime error (exit code 101)…`. A worker that stops within 10 seconds of starting waits 1 second before it starts again, then 2, 4 and up to 30, so a database that is down does not start workers in a tight loop.

A worker also stops, and starts again with new connections, when a read has not ended after 60 seconds, a change after 5 minutes, or a round of background work after 15. That happens when the database's host vanishes without closing its connections, which would otherwise leave the worker waiting for good. The log then says `a request or background job never ended`. On Linux, workers also stop within 5 seconds when the first process was killed, so that they do not answer beside the next one.

Only worker 0 publishes and unpublishes on schedule and sends webhooks, so they happen once. Each worker keeps its own copy of the headless API's answers and sees a change in PostgreSQL within 2 ms. A worker uses about 6 MB of memory when idle and up to 4 database connections, and worker 0 one more for each background job: schedules, webhooks and email. Webhooks have a job of their own, so an endpoint that never answers does not make a scheduled page late. Deliveries are forgotten after a month. On `SIGTERM` the CMS asks every worker to finish the requests it holds and waits up to 10 seconds.

Each worker answers reads on one thread. Saves and every other change, sign-ins, and media uploads and downloads run on three more, so that a change waiting for another one, or a 10 MB file, does not hold up people reading. Changes happen one at a time across the CMS; one that has waited 15 seconds for its turn gives up and asks the person to try again. These threads share the worker's 4 database connections. Handing requests to them uses Blood's slightly slower server loop, which costs about 2% of cached read throughput at 4 workers.

One more worker, numbered after the others, answers no requests. It reads each uploaded image and makes its smaller versions, one image at a time, and rests twice as long as each took, so the first start after an update can go through a large library without slowing the site. A 24-megapixel photo takes about half a second of work. The worker's memory grows to about 70 MB for such a photo, and to at most about 200 MB for the largest images it accepts; larger ones keep only the original. An image that stops the worker is left as it is after three tries. Until a version exists, requests for it get the original.

More workers than CPU cores gain nothing. Set `SITEGORE_WORKERS=1` on a machine with one core.

### Media storage

Uploaded images and PDFs stay in PostgreSQL unless `SITEGORE_MEDIA_STORE` names another place. That default needs no setup, and a database backup holds the files too. Another place keeps the database small, and backups of it fast, once there are many files.

| `SITEGORE_MEDIA_STORE` | Where files go |
| --- | --- |
| unset or empty | PostgreSQL. |
| `file:///var/lib/sitegore/media` | A folder, by its absolute path. |
| `s3://bucket` or `s3://bucket/prefix` | AWS S3 or a compatible store, such as Cloudflare R2, Railway Buckets or MinIO. |
| `az://container` or `az://container/prefix` | Azure Blob Storage. |

The `media` table keeps every file's name, size and SHA-256 either way, and the CMS still serves files itself at `/media/{id}`, so a bucket or container can stay private. The settings have the names and meanings BaddieCore gives them.

On start the CMS logs where it keeps files and tries the store: it writes and deletes a file in a folder, and asks a bucket or container for a file that is not there. When that fails, the log says why, for example a folder it may not write to, a wrong key or a bucket that does not exist. The CMS still starts, and uploads and file downloads answer `503` with the reason until it is put right. Misspelt settings stop it instead.

**A folder.** The CMS makes the folder when it is missing, and the user it runs as must be able to write there. Compose has a volume for it: put `SITEGORE_MEDIA_STORE=file:///app/media` in `.env`. In any other container, mount a volume at the folder, or the files go when the container does. Every CMS server needs the same folder, so with several servers use a bucket or container. An upload is flushed to the disk before the CMS says it is saved.

**Azure Blob Storage.** Make a storage account and a container in it; the container can be private.

| Setting | What it is |
| --- | --- |
| `AZURE_STORAGE_ACCOUNT_NAME` | The storage account. |
| `AZURE_STORAGE_ACCOUNT_KEY` | One of its two keys, under **Security + networking → Access keys**. |
| `AZURE_STORAGE_ENDPOINT` | Only outside Azure's public cloud, such as `https://<account>.blob.core.chinacloudapi.cn`, or for the Azurite emulator, `http://127.0.0.1:10000/devstoreaccount1`. |

The CMS signs in with the account key only. Managed identities and SAS tokens, which BaddieCore also takes, do not work, so the account must allow storage account key access.

This has been tested against Azurite, Microsoft's emulator, but not yet with a real storage account. Upload one file and open it before you rely on it.

**An S3-compatible bucket.**

| Setting | What it is |
| --- | --- |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | The bucket's key. Needed with a bucket. |
| `AWS_REGION` | `us-east-1` when unset. Cloudflare R2 and Railway use `auto`. |
| `AWS_ENDPOINT` | For stores other than AWS, such as `https://<account>.r2.cloudflarestorage.com`. Unset: AWS. |
| `AWS_VIRTUAL_HOSTED_STYLE_REQUEST` | `true` when the endpoint already names the bucket, as Railway's does. Otherwise requests name the bucket in the path. |

**Moving existing files out of PostgreSQL.** Set the variables and restart. Worker 0 then moves the files still in PostgreSQL into the store, 20 every 5 seconds, and logs `SiteGore moved 20 files from PostgreSQL into the media folder /app/media; 180 to go`. It reads each file back from the store and deletes it from PostgreSQL only when the bytes match, so a wrong endpoint or a full disk loses nothing; such a file stays and is tried again. Smaller versions of images made before stay in PostgreSQL. Files not moved yet are served from PostgreSQL meanwhile.

**Moving between a folder, a bucket and a container.** Every store names a file by its ID, with no extension, and an image's smaller versions by the ID and `.w480`, `.w960`, `.w1600` or `.w2400`. A version that was not copied is answered with the original. Copy the files with the provider's own tool, such as `aws s3 sync` or `azcopy`, then change the variables and restart. The CMS does not copy these itself.

**Moving back to PostgreSQL** is an export with files from the installation and an import into one without `SITEGORE_MEDIA_STORE`, from **Connected site → Export and import** or `/api/export` and `/api/import`. Exports carry the files' bytes from wherever they are.

**Back up the store separately**, a folder with any file backup, a bucket or container with the provider's versioning or replication: a database backup then holds the files' details but not their bytes. Files never change after upload, so a deleted file is the only thing to lose.

On Railway, add a bucket to the project (**New → Bucket**, or `const media = bucket("media")` in `.railway/railway.ts`) and give the `sitegore` service:

```ts
SITEGORE_MEDIA_STORE: "s3://${{media.BUCKET}}",
AWS_ENDPOINT: "https://${{media.BUCKET}}.t3.storageapi.dev",
AWS_VIRTUAL_HOSTED_STYLE_REQUEST: "true",
AWS_REGION: ref(media, "REGION"),
AWS_ACCESS_KEY_ID: ref(media, "ACCESS_KEY_ID"),
AWS_SECRET_ACCESS_KEY: ref(media, "SECRET_ACCESS_KEY"),
```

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

## Email about reviews

With a mail server, SiteGore emails administrators and reviewers when something is sent for review, and emails the editor when it is approved or sent back. Without these settings no email is sent, and editors still see the answers under Reviews.

| Variable | What it is |
| --- | --- |
| `SITEGORE_SMTP_HOST` | The mail server, such as `smtp.example.com`. |
| `SITEGORE_MAIL_FROM` | The sender, such as `SiteGore <cms@example.com>`. Your mail provider must allow it. |
| `SITEGORE_PUBLIC_URL` | The address people open the CMS at, for the links. Compose fills it in from `SITEGORE_CMS_URL`. |
| `SITEGORE_SMTP_USER`, `SITEGORE_SMTP_PASSWORD` | The sign-in, when the server wants one. The password is not stored in the database. |
| `SITEGORE_SMTP_PORT` | 587 when unset. 465 uses TLS from the first byte; every other port uses STARTTLS. |
| `SITEGORE_SMTP_TLS` | `off` sends without encryption, only for a server on the same machine or private network. It cannot be combined with a password. |

Then give members an email address on their page under Members, and press **Send me a test email** under **Connected site**, which also lists what became of the latest messages. Each member can turn the email off under their account.

Email goes out within a few seconds, from a task of its own, so a slow or broken mail server does not hold up saving, reviewing, publishing or schedules. When the server cannot be reached or asks to wait, a message is tried again for a day, after 1 minute at first and at most an hour apart. When the server refuses the address or the message for good, it is not. If the CMS stops in the moment between sending a message and noting it, that message is sent twice.

**The mail server needs TLS 1.3**, a certificate from a public authority, and an IPv4 address. Blood's TLS speaks no older version, and has not had an independent security audit. In December 2026, Gmail, Office 365, SendGrid, Mailgun, Amazon SES, Resend, Brevo and Fastmail accepted the connection on port 587. Postmark did not, because it offered no TLS 1.3.

**Railway allows SMTP only on the Pro plan and above.** On other plans every message waits and then gives up; everything else works. Set the variables on the `sitegore` service, and deploy again after changing the plan.

## Recover administrator access

When no administrator can sign in, run the CMS program against the same database:

```sh
docker compose exec cms sitegore reset-admin <username>
```

Elsewhere, run `sitegore reset-admin <username>` where the CMS runs, with `DATABASE_URL` set as the CMS has it.

It asks for the new password twice without showing it, or reads the first line of stdin when stdin is not a terminal, as in `printf '%s\n' "$PASSWORD" | sitegore reset-admin admin`. It never takes the password as an argument, because other users of the machine can see arguments. It makes `<username>` an administrator, adding the member if there is none, sets the password, ends their sessions, disconnects their agents, forgets the browsers they signed in from and clears their failed sign-ins. The running CMS needs no restart. Anyone who can run it already has the database, so it asks for nothing else.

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

**Requests may carry up to 100 header lines and 32 KiB of head.** Blood 0.0.22's HTTP server allows 32 lines and 8 KiB, with no setting to raise either, and Railway's edge adds eight lines of its own, two more than the six its documentation names (`X-Real-IP`, `X-Forwarded-Proto`, `X-Forwarded-Host`, `X-Railway-Edge`, `X-Request-Start` and `X-Railway-Request-Id`). That left a browser 24 lines: the editor's autosave got `431` with 8 extra headers, and the sign-in form with 7. So SiteGore builds with a copy of Blood's `pkg/http` in `vendor/http` with those two numbers raised; `vendor/http/PATCHES.md` says what changed and how to drop the copy. Railway's edge itself accepts up to 32 KB of headers, so the edge, not the CMS, now refuses first.

**The image builds for any x86-64 CPU.** Railway does not document the CPU models of its build and run machines, and a deploy may move between hosts. Its builders do run the AVX2 compiler. See [What the image is](#what-the-image-is).

**Railway's health check tries IPv6 first.** The CMS listens on IPv4 only, so the deploy log shows a refused connection to an `fd12:` address before the check passes. It passes once the CMS is listening; ignore that first line.

## Develop in an Amp orb

`.agents/setup` installs Clang, lld, Blood 0.0.22 and PostgreSQL 18, creates a `sitegore` role and database (password `sitegore`), and builds both programs. It takes about half a minute on a fresh orb and under a second when everything is there. `amp orb services ensure` then runs the CMS on port 3100 and the site on port 3200, each rebuilt on start, behind `scripts/orb-gateway.mjs` on port 3000. The gateway gives both one portal address, because Amp portals cannot frame each other and the editor's preview frames the site. The orb's database URL is `postgres://sitegore:sitegore@127.0.0.1:5432/sitegore?sslmode=disable`; `sslmode=disable` again because Debian's PostgreSQL serves a self-signed certificate.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request. One job installs the toolchain with `scripts/install-blood`, then runs `blood check`, `blood lint` on this repository's packages (its findings appear as annotations and do not fail the run yet), `blood test`, both builds, `scripts/process-test`, which kills workers and cuts database connections while people save, and `scripts/smoke` against the CMS it built and a PostgreSQL 18 service. Another job runs `docker compose up --build` and the same smoke test against the image Railway builds.
