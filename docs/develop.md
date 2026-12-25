# Work on SiteGore itself

[Back to README](../README.md)

Install the compiler and PostgreSQL as in [Without Docker](install.md#without-docker), then change the code, build and start again. Nothing reloads by itself.

| Folder | What it is |
| --- | --- |
| `cms/` | The CMS: admin, publishing, API, webhooks. |
| `site/` | The example website, Claret & Co. |
| `kit/` | What the two share, and what another Blood site would use: API types, a client, rich text. |
| `webp/` | A WebP encoder for photos, written for SiteGore. It needs nothing else, so another Blood program can use it as it is. |
| `js/` | The kit for React, Next.js and Astro, and two example sites. |
| `vendor/http/` | Blood's HTTP package with a higher limit for headers. See `PATCHES.md` there. |

SiteGore is pinned to **Blood 0.0.23**, in `workspace.blood` and `scripts/install-blood`. A newer compiler may refuse the code.

## Test

The tests need a database that they may fill. Each one makes a schema of its own there and drops it:

```sh
sudo -u postgres createdb -O sitegore sitegore_test
SITEGORE_TEST_DATABASE_URL='postgres://sitegore:password@127.0.0.1/sitegore_test?sslmode=disable' blood test
node --test js/kit/sitegore.test.js
```

`blood check` finds type errors in a few seconds.

## Develop in an Amp orb

`.agents/setup` installs Clang, lld, Blood 0.0.23 and PostgreSQL 18, creates a `sitegore` role and database (password `sitegore`), and builds both programs. It takes about half a minute on a fresh orb and under a second when everything is there. `amp orb services ensure` then runs the CMS on port 3100 and the site on port 3200, each rebuilt on start, behind `scripts/orb-gateway.mjs` on port 3000. The gateway gives both one portal address, because Amp portals cannot frame each other and the editor's preview frames the site. The orb's database URL is `postgres://sitegore:sitegore@127.0.0.1:5432/sitegore?sslmode=disable`; `sslmode=disable` again because Debian's PostgreSQL serves a self-signed certificate.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request. One job installs the toolchain with `scripts/install-blood`, then runs `blood check`, `blood lint` on this repository's packages (its findings appear as annotations and do not fail the run yet), `blood test`, both builds, `scripts/process-test`, which kills workers and cuts database connections while people save, and `scripts/smoke` against the CMS it built and a PostgreSQL 18 service. Another job runs `docker compose up --build` and the same smoke test against the image Railway builds.
