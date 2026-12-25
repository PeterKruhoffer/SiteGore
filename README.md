# SiteGore

SiteGore is an open source CMS. Editors build pages from components, see them on the real website while they type, and publish them. Your website, in Next.js, Astro or anything else, reads the published pages as JSON.

It is written in [Blood](https://github.com/anomalyco/blood) and modelled on [BaddieCore](https://github.com/PeterKruhoffer/baddiecore) and, through it, on Sitecore.

**Blood is in early alpha and so is this.** Try it, but read [Before you rely on it](docs/before-you-rely-on-it.md) before you put a real site on it.

## Try it

You need Git and [Docker](https://docs.docker.com/get-started/get-docker/) with Compose.

```sh
git clone https://github.com/PeterKruhoffer/SiteGore
cd SiteGore
docker compose up --build
```

The first start takes three to five minutes, because it compiles SiteGore. Then you have:

- an example website, a shop with demo pages, at `http://localhost:3001`
- the CMS at `http://localhost:3000/admin`, where you sign in as `admin` with the password `change-this-password`

Ports in use, no Docker, or no demo? See [Install SiteGore on your machine](docs/install.md).

### Make your first page

1. In the CMS, press **New page**, give it a title and create it.
2. Choose **Text** and write something. The page beside the form shows it as you type.
3. Press **Publish**, and **Publish** again in the dialog.
4. Press **View live** to see it on the website.

`Ctrl+C` stops SiteGore, and `docker compose up` starts it again with everything you made. `docker compose down -v` deletes it all.

## Where to go next

| You want to | Read |
| --- | --- |
| Show the pages on your own Next.js or Astro website | [Connect your own website](docs/connect-a-website.md) |
| Write pages, and know what editors can do | [Write and publish](docs/editing.md) |
| Put SiteGore on a server or on Railway | [Run SiteGore on a server](docs/deployment.md) |
| Back up every day, and restore | [Daily backups](docs/backups.md) |
| Upgrade, go back, or get back in | [Back up, upgrade and go back](docs/back-up-and-upgrade.md) |
| Run a second website | [Several sites in one SiteGore](docs/several-sites.md) |
| Bring a site over from BaddieCore | [Bring a site over](docs/from-baddiecore.md) |
| Let Claude or another AI agent write drafts | [Let AI agents write drafts](docs/ai-agents.md) |
| Change SiteGore's code | [Work on SiteGore itself](docs/develop.md) |

To look something up:

- [Settings](docs/settings.md), all of them in one place
- [Keep uploaded files outside the database](docs/media-storage.md), [email about reviews](docs/email.md) and [signing in through Google or Microsoft](docs/single-sign-on.md)
- [The headless API](docs/headless-api.md), and [structure in Git](docs/structure-in-git.md)
- [How it runs](docs/how-it-runs.md): processes, logs and the Docker image

## License

SiteGore is under the [MIT license](LICENSE). Blood's HTTP package in `vendor/http` and the example site's fonts in `site/assets/fonts` keep their own licenses, which are beside them.
