# Settings

[Back to README](../README.md)

SiteGore reads its settings from environment variables when it starts. With Docker Compose, put them in a file called `.env` beside `compose.yaml` and run `docker compose up -d`. **A new SiteGore needs only `DATABASE_URL` and `SITEGORE_ADMIN_PASSWORD`**, and Compose sets both.

## For Docker Compose

Before anyone but you can reach SiteGore, set the first three.

| Variable | What it is |
| --- | --- |
| `POSTGRES_PASSWORD` | The database's password. Use letters and numbers only, such as from `openssl rand -hex 32`. It counts only when the database is new. |
| `SITEGORE_ADMIN_PASSWORD` | The first password of the member `admin`, 10 characters or more. It counts only while there is no administrator. |
| `SITEGORE_API_KEY` | The key that the example website reads content with, 24 characters or more. |
| `SITEGORE_CMS_URL`, `SITEGORE_SITE_URL` | The addresses of the CMS and of the website in a browser, such as `https://cms.example.com`. |
| `SITEGORE_CMS_PORT`, `SITEGORE_SITE_PORT` | The ports on your machine, 3000 and 3001 unless you set them. |

Compose also passes on every variable below except `PORT`, `DATABASE_URL`, `SITEGORE_PREVIEW_URL`, `SITEGORE_PUBLIC_URL` and `SITEGORE_ASSETS`, which it fills in itself.

## For the CMS

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL database, as `postgres://user:password@host/database`. Add `?sslmode=disable` unless the server has a certificate that a public authority signed. |
| `SITEGORE_ADMIN_PASSWORD` | The first password of `admin`, as above. |
| `PORT` | 3000 when unset. |
| `SITEGORE_PUBLIC_URL` | The address people open the CMS at. Email needs it for its links. In Compose, set `SITEGORE_CMS_URL` instead. |
| `SITEGORE_PREVIEW_URL` | Your website's preview page, for a start. You can also set it under **Connected site**, and what you choose there stays until this variable changes. In Compose, set `SITEGORE_SITE_URL` instead. |
| `SITEGORE_API_KEY` | A key for the first site. Keys that you make under **Connected site** do the same. |
| `SITEGORE_STRUCTURE_KEY` | A key for [keeping structure in Git](structure-in-git.md), 24 characters or more. |
| `SITEGORE_DEMO` | `true` adds the demo shop, but only to a SiteGore that nobody has worked in. Compose sets it unless you say `false`. |
| `SITEGORE_WORKERS` | How many processes answer requests, 4 when unset. More than the machine has processor cores gains nothing. |
| `SITEGORE_ASSETS` | The folder with the admin's stylesheets and scripts, `cms/assets` when unset. |
| `SITEGORE_MEDIA_STORE`, `AWS_…`, `AZURE_…` | [Where uploaded files go](media-storage.md). |
| `SITEGORE_SMTP_…`, `SITEGORE_MAIL_FROM` | [Email about reviews](email.md). |
| `SITEGORE_BACKUP_…` | [Daily backups](backups.md). The CMS does not read these; the program that makes the backups does. |
| `SITEGORE_OIDC_…` | [Signing in through Google, Microsoft and others](single-sign-on.md). |

A wrong setting for the database, files, email or a key stops the CMS, and the log says which one.

## For the example website

| Variable | What it is |
| --- | --- |
| `SITEGORE_URL` | Where the website's server reaches the CMS. |
| `SITEGORE_PUBLIC_URL` | Where browsers reach the CMS, for pictures and the preview. The same as `SITEGORE_URL` when unset. |
| `SITEGORE_API_KEY` | A key that reads content. |
| `SITE_URL` | The website's own address, for search engines. Taken from each request when unset. |
| `PORT` | 4000 when unset. |
| `SITE_ASSETS` | The folder with its stylesheet and fonts, `site/assets` when unset. |
