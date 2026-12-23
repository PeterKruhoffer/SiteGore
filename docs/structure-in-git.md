# Keep structure in Git

[Back to README](../README.md)

Templates, component types and kinds of shared content are the site's structure, which the site's code depends on, so they belong in Git. `sitegore status`, `pull` and `push` keep them there as one JSON file per definition. Pages, shared content and media stay out of it; move those with **Export and import**.

```sh
sitegore status structure            # what changed in the CMS and in the files
sitegore pull structure              # CMS changes → structure/
sitegore push structure --dry-run    # check the file changes, then roll back
sitegore push structure              # file changes → this CMS
```

The commands work directly on the database in `DATABASE_URL`, like `sitegore reset-admin`. The CMS must have started once on that database, and it can keep running: a push takes effect on the next request. With Compose, run them in a one-off container that writes into the repository as you:

```sh
mkdir -p structure
docker compose run --rm --no-deps --user "$(id -u):$(id -g)" \
  --volume "$PWD/structure:/structure" cms sitegore pull /structure
```

## Each side's changes travel, and only those

The folder holds `templates/<id>.json`, `component-types/<id>.json`, `item-types/<id>.json` and `sitegore-structure.json`, which marks it as an export. An unchanged definition always gives the same file, and a formatting-only edit counts as no change.

The installation remembers what it and the files last agreed on. Against that, each command can tell which side changed a definition:

- `pull` copies only what changed in the CMS, deletions included, and lists changes in the files that are not pushed yet without touching them.
- `push` applies only what changed in the files, deletions included, and keeps definitions added or changed in the CMS that are not pulled yet.
- When a definition changed on both sides, both commands list it, change nothing, and exit with 1. `pull --force` keeps the CMS's version, and `push --force` the files'. With `--force`, the target becomes an exact copy: `push --force` also deletes definitions that exist only in the CMS, and `pull --force` discards unpushed file changes. Try `push --force --dry-run` first.

A new installation has agreed on nothing yet. Its first `push` adds what is missing and stops at any starter definition that differs from the files; use `push --force` once when the installation should match the repository exactly.

The installation keeps one record and does not know about branches. Switching to a branch that lacks a definition looks like deleting its file, so run `status` before `push` after switching, and let one checkout push to each shared installation.

## Push is all or nothing

`push` applies every change in one transaction, under the same lock as the admin. Changed definitions are stored first, so two that refer to each other can arrive together. Then each one goes through the admin's own save, which checks it and every draft against it. A deletion goes through the admin's delete, which refuses a definition that a page, shared content or another remaining definition still uses. If anything fails, nothing changes, and the message names the file. Published pages keep their own copies, so a push never changes the live site.

`pull` replaces each file whole. If it is interrupted, some files are new and some old; run it again. `push` refuses a folder that holds a temporary file an interrupted pull left, until `pull` removes it.

## Files stay inside the folder

File names come from IDs, which may only use letters, digits, hyphens and underscores. The commands refuse a definition whose ID breaks that rule, a file whose ID differs from its name, and a definition folder that is a link. `push` refuses any other file inside the definition folders, such as a link or `notes.txt`. Links are never followed when reading, and when a pull writes a file it replaces a link in its place instead of writing through it.
