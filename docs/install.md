# Install SiteGore on your machine

[Back to README](../README.md)

[The README](../README.md#try-it) has the shortest way, with Docker. This page has the choices around it, how to do without Docker, and what to check when it does not start.

SiteGore is two programs and a PostgreSQL database. The CMS is where editors work, and it hands published content to websites. The other program is an example website, a shop called Claret & Co., which you replace with [your own](connect-a-website.md).

## With Docker

You need [Docker](https://docs.docker.com/get-started/get-docker/) with Compose, Git, and about 4 GB of free disk space. The machine needs an x86-64 processor with AVX2, which nearly all have had since 2013, or an arm64 one.

`docker compose up --build` compiles both programs, which takes three to five minutes the first time. Add `-d` to run it in the background. This has been tested on Linux. Docker Desktop on a Mac or Windows should work, but nobody has tried it yet.

A file called `.env` beside `compose.yaml` changes settings. Run `docker compose up -d` after you change it.

| To | Put this in `.env` |
| --- | --- |
| Start without the demo shop | `SITEGORE_DEMO=false` |
| Use other ports than 3000 and 3001 | `SITEGORE_CMS_PORT=3500` and `SITEGORE_SITE_PORT=3501` |
| Edit on a website of your own | `SITEGORE_SITE_URL=http://localhost:4000` |

`docker compose stop` stops it and keeps everything. **`docker compose down -v` deletes everything**, which is also how you start again from nothing, for example to be rid of the demo.

## Without Docker

This is for Debian 13, Ubuntu 24.04 or newer versions of them. Get the code and what the compiler needs:

```sh
sudo apt-get install clang lld curl git postgresql
git clone https://github.com/PeterKruhoffer/SiteGore
cd SiteGore
```

Make a database. PostgreSQL started when it was installed:

```sh
sudo -u postgres psql -c "CREATE ROLE sitegore LOGIN PASSWORD 'password'" -c "CREATE DATABASE sitegore OWNER sitegore"
```

Install Blood, the language SiteGore is written in, and compile both programs. This takes about two minutes:

```sh
scripts/install-blood
export PATH="$HOME/.blood/bin:$PATH"
blood pkg fetch
blood build sitegore.main -o build/sitegore
blood build site.main -o build/site
```

Start the CMS:

```sh
export DATABASE_URL='postgres://sitegore:password@127.0.0.1/sitegore?sslmode=disable'
export SITEGORE_ADMIN_PASSWORD=change-this-password
export SITEGORE_API_KEY=local-development-api-key-change-me
export SITEGORE_PREVIEW_URL=http://localhost:3001/preview
export SITEGORE_DEMO=true
build/sitegore
```

And in a second terminal, in the same folder, the example website:

```sh
export SITEGORE_URL=http://localhost:3000
export SITEGORE_API_KEY=local-development-api-key-change-me
PORT=3001 build/site
```

Now [make your first page](../README.md#make-your-first-page). Run both programs from this folder, because they read their stylesheets and scripts from `cms/assets` and `site/assets`. [Settings](settings.md) has the other variables.

## When it does not start

The CMS says why in its log. With Docker, that is `docker compose logs cms`, also when Compose only says that a container is `unhealthy`.

| What you see | What to do |
| --- | --- |
| `port is already allocated` | Something else uses port 3000 or 3001. Choose others, as above. |
| `PostgreSQL refuses the user name or password` | Without Docker: check the password in `DATABASE_URL`. With Docker: `POSTGRES_PASSWORD` counts only when the database is new, so put the first one back. If there is nothing to keep, `docker compose down -v` starts over. |
| `PostgreSQL does not answer` | See that it runs, with `pg_lsclusters`, or `docker compose ps`. |
| The password `change-this-password` is refused | `SITEGORE_ADMIN_PASSWORD` only counts when there is no administrator yet. [Set a new password](back-up-and-upgrade.md#nobody-can-sign-in). |
| `illegal instruction` during the build | The processor lacks AVX2. Build the image on another machine: the finished programs run on any x86-64 processor. |
| The example website says that nothing is published | That is right for a new SiteGore without the demo. Open Home in the CMS and publish it. |
