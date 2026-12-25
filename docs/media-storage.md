# Keep uploaded files outside the database

[Back to README](../README.md)

Uploaded images and PDFs are in PostgreSQL unless you say otherwise. That needs no setup, and a database backup holds the files too, so start there. Once you have thousands of photos, a folder or a bucket keeps the database small and its backups fast.

Whichever you choose, the CMS still serves the files itself at `/media/{id}`, so a bucket can stay private and websites need no change. Files can be up to 10 MB each.

## Choose a place

| `SITEGORE_MEDIA_STORE` | Where files go |
| --- | --- |
| not set | PostgreSQL. |
| `file:///app/media` | A folder, by its absolute path. |
| `s3://bucket` or `s3://bucket/folder` | AWS S3 or a store that works like it, such as Cloudflare R2, Railway Buckets or MinIO. |
| `az://container` or `az://container/folder` | Azure Blob Storage. |

1. Back up the database.
2. Put the settings for the place in `.env`, or wherever [the CMS's settings](settings.md) are, and restart the CMS.
3. Read the log. It names the place, and says so if the CMS cannot use it: a folder it may not write to, a wrong key or a bucket that does not exist. Until that is put right, uploads and files answer `503` with the reason.
4. Upload an image and open it.

Files that are in the database already move by themselves, 20 every 5 seconds. The log counts down: `SiteGore moved 20 files from PostgreSQL into the media folder /app/media; 180 to go`. Each is deleted from the database only after SiteGore has read it back from the new place and compared it, so a full disk or a wrong address loses nothing. Visitors see every file meanwhile.

**[Daily backups](backups.md) include the files, wherever they are.** If you back up some other way, back up two things from now on: a database backup then has the files' names but not their contents. Files never change after the upload, so a copy that only adds new ones is enough.

## A folder

In Compose, put this in `.env`:

```sh
SITEGORE_MEDIA_STORE=file:///app/media
```

The files are then in the volume `media_data`. This copies them to a folder called `media-backup`:

```sh
docker compose cp cms:/app/media ./media-backup
```

And this puts them back. Uid 65532 is the user that the CMS runs as:

```sh
docker compose cp ./media-backup/. cms:/app/media
docker compose run --rm --no-deps --user 0 --cap-add CHOWN --entrypoint /bin/busybox cms chown -R 65532:65532 /app/media
```

In a container of your own, mount a volume at the folder, or the files go when the container does. The user that the CMS runs as must be able to write there. With several CMS servers, use a bucket instead, because each needs the same files.

## An S3-compatible bucket

| Setting | What it is |
| --- | --- |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | The bucket's key. Needed with a bucket. |
| `AWS_REGION` | `us-east-1` when unset. Cloudflare R2 and Railway use `auto`. |
| `AWS_ENDPOINT` | For stores other than AWS, such as `https://<account>.r2.cloudflarestorage.com`. Unset: AWS. |
| `AWS_VIRTUAL_HOSTED_STYLE_REQUEST` | `true` when the endpoint already names the bucket, as Railway's does. Otherwise requests name the bucket in the path. |

Only a simulated store has been tried so far, not AWS, R2 or Railway themselves. Upload one file and open it before you rely on it.

On Railway, add a bucket to the project (**New → Bucket**, or `const media = bucket("media")` in `.railway/railway.ts`) and give the `sitegore` service:

```ts
SITEGORE_MEDIA_STORE: "s3://${{media.BUCKET}}",
AWS_ENDPOINT: "https://${{media.BUCKET}}.t3.storageapi.dev",
AWS_VIRTUAL_HOSTED_STYLE_REQUEST: "true",
AWS_REGION: ref(media, "REGION"),
AWS_ACCESS_KEY_ID: ref(media, "ACCESS_KEY_ID"),
AWS_SECRET_ACCESS_KEY: ref(media, "SECRET_ACCESS_KEY"),
```

## Azure Blob Storage

Make a storage account and a container in it; the container can be private.

| Setting | What it is |
| --- | --- |
| `AZURE_STORAGE_ACCOUNT_NAME` | The storage account. |
| `AZURE_STORAGE_ACCOUNT_KEY` | One of its two keys, under **Security + networking → Access keys**. |
| `AZURE_STORAGE_ENDPOINT` | Only outside Azure's public cloud, such as `https://<account>.blob.core.chinacloudapi.cn`, or for the Azurite emulator, `http://127.0.0.1:10000/devstoreaccount1`. |

The CMS signs in with the account key only. Managed identities and SAS tokens, which BaddieCore also takes, do not work, so the account must allow storage account key access.

This has been tested against Azurite, Microsoft's emulator, but not yet with a real storage account. Upload one file and open it before you rely on it.

## Move somewhere else later

**Between a folder, a bucket and a container**, copy the files with the provider's own tool, such as `aws s3 sync` or `azcopy`, then change the settings and restart. Every place names a file by its ID, with no extension, so nothing else changes. An image's smaller versions have `.w480`, `.w960`, `.w1600` or `.w2400` after the ID, and a lighter one of the same size has `.full`, and SiteGore answers with the original where one was not copied.

**Back to PostgreSQL** there is no switch. Export the content with its files, and import it into a new SiteGore without `SITEGORE_MEDIA_STORE`, both under **Connected site → Export and import**. An export has drafts only and at most 20 MB of files, so this suits small sites. For more, the same page shows the commands that send files one by one.
