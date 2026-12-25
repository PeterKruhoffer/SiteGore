# Run SiteGore on a server

[Back to README](../README.md)

This guide puts the CMS and the example website on a Linux server with Docker Compose, each at its own `https` address. To use Railway instead, go to [Deploy to Railway](#deploy-to-railway). Read [Before you rely on it](before-you-rely-on-it.md) first: SiteGore is an early alpha.

You need:

- A server with Docker, Compose and Git. Compiling SiteGore takes about 2 GB of free memory and a processor with AVX2 or an arm64 one. Running it takes far less, so you can also [build elsewhere](#build-on-another-machine).
- Two names that lead to the server, such as `cms.example.com` and `www.example.com`.

## 1. Get the code and choose passwords

```sh
git clone https://github.com/PeterKruhoffer/SiteGore
cd SiteGore
cat > .env <<END
POSTGRES_PASSWORD=$(openssl rand -hex 32)
SITEGORE_ADMIN_PASSWORD=$(openssl rand -hex 12)
SITEGORE_API_KEY=$(openssl rand -hex 32)
SITEGORE_CMS_URL=https://cms.example.com
SITEGORE_SITE_URL=https://www.example.com
SITEGORE_DEMO=false
END
chmod 600 .env
```

Put your own addresses in `.env`, and keep a copy of the file somewhere safe. **Do this before the first start.** The two passwords count only when the database is new.

## 2. Start it

```sh
docker compose up --build -d
docker compose ps
```

After a few minutes, all three services say `healthy`. They listen on this machine only, so nobody else reaches them yet, and they start again by themselves when the server does.

## 3. Put HTTPS in front

A reverse proxy takes the visitors, handles the certificates and passes requests on. [Caddy](https://caddyserver.com/docs/install) does it with this in `/etc/caddy/Caddyfile`, and gets the certificates itself:

```
cms.example.com {
	reverse_proxy 127.0.0.1:3000
}

www.example.com {
	reverse_proxy 127.0.0.1:3001
}
```

Run `sudo systemctl reload caddy`. Another proxy must send the headers `Host` and `X-Forwarded-Proto`, and accept request bodies of 32 MB, the largest import. For nginx that is `proxy_set_header Host $host;`, `proxy_set_header X-Forwarded-Proto $scheme;` and `client_max_body_size 32m;`.

SiteGore locks a username for ten minutes after eight wrong passwords. Limit sign-in attempts per address in the proxy too, if it can.

## 4. Sign in

Open `https://cms.example.com/admin` and sign in as `admin` with the password from `.env`. Then:

1. Choose a password of your own under your name.
2. Add the other editors under **Members**. An editor works on the paths you choose and sends pages for review. A reviewer publishes. An administrator does everything.
3. Publish Home, and look at `https://www.example.com`.
4. Make the [first backup](back-up-and-upgrade.md), and set up the nightly one.

## Next

- Replace the example website with [your own](connect-a-website.md). It can run anywhere that reaches the CMS. Then remove the `site` service from `compose.yaml`, or just stop it.
- Turn on [email about reviews](email.md), [signing in through Google or Microsoft](single-sign-on.md) or [another place for files](media-storage.md).
- Add [a second site](several-sites.md).

To watch SiteGore, ask for `/health` on the CMS. It answers 200 only while the database works. `docker compose logs cms` has the errors. [How it runs](how-it-runs.md) explains what the log says and what the processes do.

## Build on another machine

The programs in the image run on any x86-64 processor, or on arm64 when built there. Build the image where there is room and carry it over:

```sh
docker compose build cms
docker save sitegore | gzip | ssh server 'gunzip | docker load'
```

On the server, leave out `--build`, as in `docker compose up -d`.

## Deploy to Railway

`.railway/railway.ts` declares three things in a Railway project: a `Postgres` database (Railway's `postgres-ssl:18`), the `sitegore` CMS service and the `site` service. Both services build the root `Dockerfile`; the site's start command is `site`. Both listen on port 8080 and use `/health` as Railway's health check.

You need the Railway CLI 5.42.1 or newer and Node 22 or newer. From a checkout of SiteGore:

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

Create both domains before the first deploy: the CMS's preview address and the site's media links use them. `railway up` uploads this checkout, so it deploys what you have, not a branch on GitHub. The admin password and API key are generated on the first apply; read them in the Railway dashboard under the `sitegore` service's Variables (`SITEGORE_ADMIN_PASSWORD`), or with `railway variables --service sitegore`. Sign in at the CMS domain as `admin`. It starts with the demo shop. For an empty CMS, set `SITEGORE_DEMO` to `false` in `.railway/railway.ts` before the first deploy.

To upgrade, back up the database, pull the new code and run the two `railway up` commands again. [Back up, upgrade and go back](back-up-and-upgrade.md#without-docker-or-on-railway) has more.

### Why the configuration looks like this

**`DATABASE_URL` is the private address with `?sslmode=disable`.** It reads `${{Postgres.DATABASE_URL}}?sslmode=disable`, which becomes `postgresql://postgres:…@postgres.railway.internal:5432/railway?sslmode=disable`. Railway's Postgres turns TLS on with a certificate from its own certificate authority. SiteGore's PostgreSQL client defaults to `sslmode=prefer`, upgrades to TLS when the server offers it, then refuses the certificate it cannot verify, and does not fall back to plain TCP. The private network already encrypts traffic between services with WireGuard, so TLS off on this hop loses nothing. Never use `DATABASE_PUBLIC_URL` with `sslmode=disable`.

**The project needs a Railway environment created after 2025-10-16.** SiteGore's PostgreSQL and HTTP libraries dial and listen on IPv4 only. In newer environments `*.railway.internal` resolves to IPv4 and IPv6; in older ones it resolves to IPv6 only, and the CMS then fails with "host resolved only to IPv6 addresses". A new project gets a new environment.

**Requests may carry up to 100 header lines and 32 KiB of head.** Blood 0.0.22's HTTP server allows 32 lines and 8 KiB, with no setting to raise either, and Railway's edge adds eight lines of its own, two more than the six its documentation names (`X-Real-IP`, `X-Forwarded-Proto`, `X-Forwarded-Host`, `X-Railway-Edge`, `X-Request-Start` and `X-Railway-Request-Id`). That left a browser 24 lines: the editor's autosave got `431` with 8 extra headers, and the sign-in form with 7. So SiteGore builds with a copy of Blood's `pkg/http` in `vendor/http` with those two numbers raised; `vendor/http/PATCHES.md` says what changed and how to drop the copy. Railway's edge itself accepts up to 32 KB of headers, so the edge, not the CMS, now refuses first.

**The image builds for any x86-64 CPU.** Railway does not document the CPU models of its build and run machines, and a deploy may move between hosts. Its builders do run the AVX2 compiler. See [the image](how-it-runs.md#the-image).

**Railway's health check tries IPv6 first.** The CMS listens on IPv4 only, so the deploy log shows a refused connection to an `fd12:` address before the check passes. It passes once the CMS is listening; ignore that first line.
