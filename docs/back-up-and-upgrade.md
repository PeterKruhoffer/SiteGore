# Back up, upgrade and go back

[Back to README](../README.md)

These commands are for SiteGore [in Docker Compose](deployment.md), run from its folder. [Without Docker or on Railway](#without-docker-or-on-railway) has the differences.

**Back up before every upgrade.** SiteGore is an early alpha, and only a backup can take you back after an upgrade that changed the database.

## Back up

**For a site that people work on, turn on [daily backups](backups.md).** They run by themselves, are encrypted, include uploaded files wherever they are, and warn in the admin when one fails. With them on, this makes one more at any time:

```sh
docker compose run --rm backup now
git rev-parse --short HEAD        # write this down: you need the version to go back
```

Without them, make one by hand:

```sh
mkdir -p backups
docker compose exec -T postgres pg_dump -U sitegore sitegore > "backups/$(date +%F-%H%M)-$(git rev-parse --short HEAD).sql"
```

The name has the time and the version of SiteGore that made the backup, such as `2026-12-25-0830-49e9289.sql`. The file is not encrypted, and it does not have [uploaded files that are outside the database](media-storage.md).

You can do either while people work. **An export from the admin is no backup.** Neither kind holds `.env`, so keep a copy of that in a password manager.

## Restore a backup

[Restore a daily backup](backups.md#restore) is about those. For one you made by hand, this puts it in place of what SiteGore has now. The database you had stays beside it under another name, in case you picked the wrong file.

```sh
docker compose stop cms site
docker compose exec -T postgres psql -U sitegore -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE sitegore RENAME TO sitegore_old" -c "CREATE DATABASE sitegore"
docker compose exec -T postgres psql -U sitegore -d sitegore -q -v ON_ERROR_STOP=1 < backups/2026-12-25-0830-49e9289.sql
docker compose up -d
```

Look around in the CMS and on the website. When all is well, delete the old database:

```sh
docker compose exec -T postgres psql -U sitegore -d postgres -c "DROP DATABASE sitegore_old"
```

On a new machine, get the version that the backup's name ends in and start only the database, with `docker compose up -d postgres`. Then run the same four lines.

## Upgrade

```sh
git pull
docker compose up --build -d
docker compose logs -f cms
```

Building takes a few minutes, and the old version keeps running meanwhile. Then SiteGore is away for a few seconds. The new version changes the database when it starts. Each change happens completely or not at all, so an upgrade that is cut off goes on at the next start. `SiteGore worker 0 listens on port 3000` in the log means that it is done, and `Ctrl+C` leaves the log.

If your website uses the JavaScript kit, [install the new one](connect-a-website.md#1-install-the-kit) as well.

There are no numbered releases yet. `git log` lists what is new, and a green tick beside a commit [on GitHub](https://github.com/PeterKruhoffer/SiteGore/commits/main) means that its tests passed.

## Go back to an earlier version

An older SiteGore needs a backup from before the upgrade.

With daily backups, [restore that one](backups.md#restore) first. In place of the last command there, run `git checkout 49e9289`, with the version you wrote down, and `docker compose up --build -d`. The order matters, because an older version may not be able to restore.

With one you made by hand:

```sh
docker compose stop cms site
git checkout 49e9289        # the version in the name of the backup
```

Now restore the backup as above, but end with `docker compose up --build -d`, so that the old version is built. Everything done since the backup is missing afterwards. It is still in `sitegore_old`.

`git checkout main` takes you to the newest version again.

**Do not start an older version on a newer database.** It may seem to work. A version from before [several sites](several-sites.md) (24 December 2026, `18cfb8d`) can edit there but not publish. If there is a second site, it mixes the sites' content, and any API key reads all of it.

## Nobody can sign in

This sets a new password for `admin`, and makes that member if it is gone:

```sh
docker compose exec cms sitegore reset-admin admin
```

It asks for the password twice. The member becomes an administrator, and is signed out everywhere, with their agents and known browsers forgotten. The CMS needs no restart. In a script, send the password to it: `printf '%s\n' "$PASSWORD" | docker compose exec -T cms sitegore reset-admin admin`.

Eight wrong passwords lock a username for ten minutes. Waiting is enough then.

## Without Docker or on Railway

[Daily backups](backups.md) work [without Docker](backups.md#without-docker) and [on Railway](backups.md#on-railway) too. For one by hand, use PostgreSQL's own programs with the `DATABASE_URL` that the CMS has: `pg_dump "$DATABASE_URL" > backup.sql`, and `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backup.sql` into an empty database. Run `sitegore reset-admin admin` where the CMS runs, with `DATABASE_URL` set.

`pg_dump` must be at least as new as the database server, which is PostgreSQL 18 in Compose and on Railway.

Railway starts the new version before it stops the old one, so the old one still answers visitors on the upgraded database for a moment. When that upgrade is the one that brought several sites, publishing and schedules fail in the old version meanwhile, and happen when the new one runs.
