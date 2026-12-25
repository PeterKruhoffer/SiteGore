# Daily backups

[Back to README](../README.md)

SiteGore can back itself up every day: the whole database, with members, history, schedules and settings, and every uploaded file, wherever files are kept. The backups are encrypted and go to a folder, a bucket or Azure. The admin shows when the last good one ran, and warns when one fails or is late.

It is off until you turn it on. An export from the admin does not replace it, because an export leaves out what is live, history, schedules, members and settings.

## Turn it on

This is for SiteGore in Docker Compose. There are other steps for [a machine without Docker](#without-docker) and for [Railway](#on-railway). In SiteGore's folder:

```sh
cat >> .env <<END
COMPOSE_PROFILES=backup
SITEGORE_BACKUP_PASSWORD=$(openssl rand -hex 32)
END
docker compose up --build -d
docker compose logs -f backup
```

The first backup starts at once, and the log ends with `The backup is complete`. After that there is one every 24 hours. One that fails is tried again every hour.

**Copy the password from `.env` to a password manager now.** Without it nobody can read the backups, you included, and `.env` goes when the machine does.

### Keep them on another machine

The backups are now in the folder `daily-backups`, beside `compose.yaml`. That helps when somebody deletes the wrong thing, but not when the machine is lost. **Send them to a bucket instead**, for example at Cloudflare R2 or Backblaze B2, which are both free up to 10 GB. Make a private bucket and a key that may read and write in that bucket only, and add to `.env`:

```sh
SITEGORE_BACKUP_TO=s3:https://<account>.r2.cloudflarestorage.com/sitegore-backups
SITEGORE_BACKUP_ACCESS_KEY_ID=...
SITEGORE_BACKUP_SECRET_ACCESS_KEY=...
```

Then run `docker compose up -d`. The first backup in the bucket starts at once.

| Setting | What it is |
| --- | --- |
| `SITEGORE_BACKUP_TO` | Where backups go: `s3:https://<host>/<bucket>/<folder>`, `azure:<container>:/<folder>`, or [another place restic knows](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html). In Compose, unset means the folder `daily-backups`. |
| `SITEGORE_BACKUP_FOLDER` | In Compose, another folder of the machine for them, such as one on a second disk. When you change it later, move what is in the old folder there first. |
| `SITEGORE_BACKUP_ACCESS_KEY_ID`, `SITEGORE_BACKUP_SECRET_ACCESS_KEY`, `SITEGORE_BACKUP_REGION` | For `s3:`. Most stores need no region. |
| `SITEGORE_BACKUP_AZURE_ACCOUNT`, `SITEGORE_BACKUP_AZURE_KEY` | For `azure:`. |

Two installations must not share one folder of a bucket. If a new and empty SiteGore is pointed at the backups of an old one, it refuses to add to them.

## What is kept

The last backup of each of the latest 7 days, 4 weeks and 6 months. Only what changed takes new space, so half a year of backups is usually little more than one. Every backup also checks the ones before it, and reads all of them again in the course of a month.

A backup does not stop anybody's work. While a site with 1.6 GB of files was backed up in 44 seconds on a machine with 4 cores, the slowest page read took 0.1 seconds and the slowest save 0.2. It needs free disk space while it runs: twice the size of the files that are in the database, or the size of the bucket that files are in.

When you restore, what was done since the backup is lost, so at most a day. To make one right now, for example [before an upgrade](back-up-and-upgrade.md):

```sh
docker compose run --rm backup now
```

## See how they are doing

An administrator finds **Backups** under **Connected site**: when the last good one ran, where it is kept, and why the last one failed. When one fails, or none has succeeded for 30 hours, administrators see a warning above the list of pages. SiteGore sends no email about it.

A failed backup says what to do. Three that need explaining:

- **Uploaded files are missing from the media store.** The backup was made, but files that the CMS lists are gone or cut short. Upload them again, or delete them under **Media**. Old backups are not deleted meanwhile.
- **The backups are not there any more.** SiteGore made backups in this place before, and now it is empty. Usually a disk is not mounted. It does not start again by itself, because that would look as if all was well.
- **The backups are of another SiteGore.** See [An empty machine](#an-empty-machine).

If you stop making backups, turn the warning off with **Forget these backups**.

## Protect them

**Treat a backup like the database itself.** It holds members' names, email addresses and password hashes, drafts nobody has published, the secrets that sign webhooks, and the secret of [single sign-on](single-sign-on.md).

- The backups are encrypted with `SITEGORE_BACKUP_PASSWORD` before they leave the machine, so whoever runs the bucket cannot read them. Anybody with that password and the backups can read everything.
- Keep the bucket private, and give the key access to that bucket only.
- Whoever takes over the server also has the key, and can delete the backups. If your provider can keep deleted files for some weeks, as Backblaze B2 and AWS S3 can, turn that on.
- After a leak, change the members' passwords, the API keys and the webhooks. A new backup password does not help against old copies.

`.env` is not in the backup. Keep a copy of it in a password manager.

## Restore

`docker compose run --rm backup list` shows the backups. `latest` is the newest one; use an ID from the list for another.

```sh
docker compose stop cms site backup
docker compose run --rm backup restore latest
docker compose up -d
```

The database goes back as a whole or not at all, and the restore refuses to run while the CMS does. What was in the database is not deleted. It stays beside the restored content under a name that the command prints, such as `before_restore_20261225_040126`. Look around in the CMS and on the website, and when all is well, delete it:

```sh
docker compose exec postgres psql -U sitegore -c 'DROP SCHEMA before_restore_20261225_040126 CASCADE'
```

Uploaded files that the backup has are put back where they are missing. Newer ones are left alone.

**What was due in the meantime happens when the CMS starts**: pages that were scheduled go live or offline, and webhooks that had not been delivered are sent. Everybody can sign in with the password they had at the time of the backup.

### An empty machine

Get SiteGore, and put your copy of `.env` beside `compose.yaml`. If the backups were in a folder, put the folder back as `daily-backups`. Then, **before you start anything else**:

```sh
docker compose run --build --rm backup restore latest
docker compose up --build -d
```

If you started the CMS first, no harm is done: the new, empty CMS does not touch the old backups, and says so in the admin. Restore as above.

### An older backup in a newer SiteGore

Restore it in the same way. The CMS brings the database up to date when it starts, as in any upgrade.

The other way round does not work. To [go back to an older SiteGore](back-up-and-upgrade.md#go-back-to-an-earlier-version), restore a backup that it made itself.

### Try it

A backup is only sure to work once you have restored it. Now and then, restore the latest one on your own computer, following [An empty machine](#an-empty-machine). Leave `COMPOSE_PROFILES`, `SITEGORE_MEDIA_STORE` and the `SITEGORE_SMTP_*` settings out of that copy's `.env`, so that it does not add backups, write to the real files or send email. If your files are outside the database, use `SITEGORE_MEDIA_STORE=file:///app/media` there. Afterwards, `docker compose down -v` deletes the copy.

## Without Docker

`scripts/backup` does the work. It needs `pg_dump` at least as new as the PostgreSQL server, `restic` 0.16 or newer, and `rclone` if uploaded files are in a bucket or in Azure. On Debian 13 or Ubuntu 24.04:

```sh
sudo apt-get install postgresql-client restic rclone
```

Put the settings in a file that only root can read, such as `/etc/sitegore-backup.env`: the ones above, and `DATABASE_URL`, `SITEGORE_MEDIA_STORE` and the `AWS_*` or `AZURE_*` settings just as the CMS has them. `SITEGORE_BACKUP_TO` may be a folder here, such as `/mnt/backup-disk/sitegore`. Put quotes around values with spaces or signs such as `&`. Then add a line to `/etc/crontab`:

```
15 3 * * * root bash -c 'set -a; . /etc/sitegore-backup.env; exec /opt/SiteGore/scripts/backup now' >>/var/log/sitegore-backup.log 2>&1
```

To restore, stop the CMS, run the same with `restore latest` in place of `now`, and start the CMS again. On an empty machine, make the empty database first.

## On Railway

Railway has backups of its own, and SiteGore's go together well with them.

**Railway's own** are copies of the database's disk. Open the `Postgres` service, then **Backups**, and choose **Daily** and **Weekly**. They are kept for 6 and 27 days. New databases on the Pro plan have them on from the start. They cost $0.15 a month for each GB that changed, which is cents for a small site, and are the quickest way back after a mistake. But they do not include files in a bucket, they can only be restored in the same project, and they go when the disk is wiped. SiteGore's admin does not know about them.

**SiteGore's** can go to another provider, include files in a bucket, and show in the admin. They run as a service that starts once a day and stops when it is done. Make a bucket and a key as [above](#keep-them-on-another-machine), then add to `.railway/railway.ts`:

```ts
const backup = service("backup", {
  build: { builder: "DOCKERFILE", dockerfilePath: "scripts/backup.Dockerfile" },
  start: "backup now",
  // Every day at 02:15 UTC.
  deploy: { cronSchedule: "15 2 * * *", restartPolicyType: "NEVER" },
  env: {
    DATABASE_URL: cms.env.DATABASE_URL,
    SITEGORE_BACKUP_TO: "s3:https://<account>.r2.cloudflarestorage.com/sitegore-backups",
    // Set these three in the dashboard. preserve() leaves them as they are.
    SITEGORE_BACKUP_PASSWORD: preserve(),
    SITEGORE_BACKUP_ACCESS_KEY_ID: preserve(),
    SITEGORE_BACKUP_SECRET_ACCESS_KEY: preserve(),
  },
});
```

Add `backup` to `resources` at the end of the file, and `preserve` to the names imported at the top. If the CMS has `SITEGORE_MEDIA_STORE`, give this service that and the `AWS_*` settings too. Then:

```sh
railway config plan
railway config apply
```

Set the three secrets under the `backup` service's **Variables**, run `railway up --service backup --ci`, and start the first backup with `railway cron run --service backup`. Look in the admin whether it worked.

For a site with less than 10 GB of content and files, expect a few cents a month at Railway, for a minute of computing a day and $0.05 for each GB sent out, and nothing for the bucket at Cloudflare R2 or Backblaze B2. Above 10 GB, R2 takes $0.0185 a month for each GB from January 2027, and B2 $0.007.

To restore, stop the CMS with `railway down --service sitegore` and run the restore on your own computer. `DATABASE_PUBLIC_URL` is among the `Postgres` service's variables:

```sh
docker build -t sitegore-backup -f scripts/backup.Dockerfile .
docker run --rm -e DATABASE_URL='<DATABASE_PUBLIC_URL>' -e SITEGORE_BACKUP_TO='...' -e SITEGORE_BACKUP_PASSWORD='...' \
  -e SITEGORE_BACKUP_ACCESS_KEY_ID='...' -e SITEGORE_BACKUP_SECRET_ACCESS_KEY='...' sitegore-backup restore latest
```

Add the media settings here too, if the CMS has them. Then start the CMS with `railway up --service sitegore --ci`.

**The Railway steps have not been tried on Railway yet.** The same image and commands have been tested in Docker Compose, with files in the database, in a folder, in S3-compatible buckets and in Azure's emulator.
