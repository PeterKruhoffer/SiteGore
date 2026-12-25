# Keep structure in Git

[Back to README](../README.md)

Templates, component types and kinds of shared content are the site's structure, which the site's code depends on, so they belong in Git. `sitegore status`, `pull` and `push` keep them there as one JSON file per definition. Pages, shared content and media stay out of it; move those with **Export and import**.

An installation with [several sites](several-sites.md) has one structure, which they share, so it needs one folder and one key. A template made for some of the sites names them in `sites`.

## Set it up

1. In the CMS, make a key under **Connected site → API keys** that may **Only keep structure in Git**.
2. Get the `sitegore` program. It is in the Docker image that `docker compose up --build` made on your machine, or make the image with `docker build -t sitegore .` in a checkout of SiteGore. Without Docker, it is `build/sitegore`.
3. In your website's repository, copy the structure out of the CMS and commit it:

   ```sh
   export SITEGORE_URL=https://cms.example.com
   read -rs SITEGORE_STRUCTURE_KEY && export SITEGORE_STRUCTURE_KEY
   mkdir -p structure
   docker run --rm -e SITEGORE_URL -e SITEGORE_STRUCTURE_KEY --user "$(id -u):$(id -g)" \
     --volume "$PWD/structure:/structure" sitegore sitegore pull /structure
   ```

   For a CMS on the same machine, set `SITEGORE_URL=http://localhost:3000` and add `--network host` after `--rm`.

## The commands

```sh
sitegore status structure            # what changed in the CMS and in the files
sitegore pull structure              # CMS changes → structure/
sitegore push structure --dry-run    # check the file changes, then roll back
sitegore push structure              # file changes → this CMS
```

They talk to the CMS over HTTPS, so they work the same from your computer, a server and CI, and nobody opens the database. They read two variables:

- `SITEGORE_URL`, the CMS's address, such as `https://cms.example.com`. Plain `http://` works only to this machine, such as `http://localhost:3000`, or to a host name without a dot, such as `http://cms:3000` in Compose; anywhere else it would send the key unencrypted. The certificate must verify, and the commands do not follow redirects, so the key goes to no other address.
- `SITEGORE_STRUCTURE_KEY`, a structure key. An administrator makes one under **Connected site** with **Only keep structure in Git**. It does not expire and is deleted there. It reaches only these commands, not pages, shared content, media or members. The commands never take it as an argument and never print it.

The CMS also accepts the key in its own `SITEGORE_STRUCTURE_KEY`, at least 24 characters, which suits a CI job that starts a fresh installation. Unset it and restart the CMS, and that key stops working.

## Push from CI

A GitHub Actions job in your website's repository, with the key as a secret. It builds SiteGore each time, which takes about five minutes:

```yaml
  structure:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - run: docker build -t sitegore https://github.com/PeterKruhoffer/SiteGore.git#main
      - run: docker run --rm -e SITEGORE_URL -e SITEGORE_STRUCTURE_KEY --volume "$PWD/structure:/structure" sitegore sitegore push /structure
        env:
          SITEGORE_URL: https://cms.example.com
          SITEGORE_STRUCTURE_KEY: ${{ secrets.SITEGORE_STRUCTURE_KEY }}
```

## Each side's changes travel, and only those

The folder holds `templates/<id>.json`, `component-types/<id>.json`, `item-types/<id>.json` and `sitegore-structure.json`, which marks it as an export. An unchanged definition always gives the same file, and a formatting-only edit counts as no change.

Help texts, limits and starting values are part of a field, as `help`, `max_length` and `starting_value`. An image field's default size is `image_size`, such as `{ "width": 1200, "height": 800 }`. What a template starts new pages with is in its file as `starting_components`. Those components can name pictures, pages and shared content, which stay out of Git: where one is missing, new pages leave that value out.

The installation remembers what it and the files last agreed on. A first pull into a new folder writes everything. After that, each command can tell which side changed a definition:

- `pull` copies only what changed in the CMS, deletions included, and lists changes in the files that are not pushed yet without touching them.
- `push` applies only what changed in the files, deletions included, and keeps definitions added or changed in the CMS that are not pulled yet.
- When a definition changed on both sides, both commands list it, change nothing, and exit with 1. `pull --force` keeps the CMS's version, and `push --force` the files'. With `--force`, the target becomes an exact copy: `push --force` also deletes definitions that exist only in the CMS, and `pull --force` discards unpushed file changes. Try `push --force --dry-run` first.

A new installation has agreed on nothing yet. Its first `push` adds what is missing and stops at any starter definition that differs from the files; use `push --force` once when the installation should match the repository exactly.

The installation keeps one record and does not know about branches. Switching to a branch that lacks a definition looks like deleting its file, so run `status` before `push` after switching, and let one checkout push to each shared installation.

## Push is all or nothing

The CMS applies a push in one transaction, under the same lock as the admin. Changed definitions are stored first, so two that refer to each other can arrive together. Then each one goes through the admin's own save, which checks it and every draft against it. A deletion goes through the admin's delete, which refuses a definition that a page, shared content or another remaining definition still uses. If anything fails, nothing changes, and the message names the file. Published pages keep their own copies, so a push never changes the live site.

A push refuses an [icon](headless-api.md#icons-in-rich-text) whose picture is in another installation's media library, because files do not travel this way. For icons kept in Git, use a path on your site or a full `https://` address, or bring the files over first with **Export and import**, which keeps their IDs.

If the connection breaks during a push, the push applied completely or not at all; `status` shows which. `pull` replaces each file whole. If it is interrupted, some files are new and some old; run it again. `push` refuses a folder that holds a temporary file an interrupted pull left, until `pull` removes it.

## Files stay inside the folder

File names come from IDs, which may only use letters, digits, hyphens and underscores. The CMS checks every file it is sent again. The commands refuse a definition whose ID breaks that rule, a file whose ID differs from its name, and a definition folder that is a link. `push` refuses any other file inside the definition folders, such as a link or `notes.txt`. Links are never followed when reading, and when a pull writes a file it replaces a link in its place instead of writing through it.
