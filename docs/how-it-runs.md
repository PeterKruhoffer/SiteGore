# How it runs

[Back to README](../README.md)

This is for whoever keeps SiteGore running and wants to know what its log and its processes mean. You do not need it to install SiteGore.

SiteGore is two programs and a PostgreSQL database. The CMS (`sitegore`) serves the admin and the API for websites. The example website (`site`) reads published content from the CMS. One Docker image holds both: it starts the CMS by default and the website with the command `site`.

## Workers

A runtime error in Blood (exit code 101) ends the process it happens in. So the CMS's first process starts `SITEGORE_WORKERS` worker processes, 4 by default, that share one port, and starts a worker again as soon as it stops. A bug in one request then fails only the requests that worker holds; the others keep their connections, and uploads and downloads in progress on them finish. The log shows the error and its source line, then `SiteGore worker 0 stopped with a runtime error (exit code 101)…`. A worker that stops within 10 seconds of starting waits 1 second before it starts again, then 2, 4 and up to 30, so a database that is down does not start workers in a tight loop.

A worker also stops, and starts again with new connections, when a read has not ended after 60 seconds, a change after 5 minutes, or a round of background work after 15. That happens when the database's host vanishes without closing its connections, which would otherwise leave the worker waiting for good. The log then says `a request or background job never ended`. On Linux, workers also stop within 5 seconds when the first process was killed, so that they do not answer beside the next one.

Only worker 0 publishes and unpublishes on schedule and sends webhooks, so they happen once. Each worker keeps its own copy of the headless API's answers and sees a change in PostgreSQL within 2 ms. A worker uses about 6 MB of memory when idle. The first listing a site asks for makes it keep a summary of each of that site's live pages, about 3.5 KB per page, so 20,000 pages take about 70 MB in each worker. After a publish it reads only the pages that changed again, or all of them when an address changed. A worker uses up to 4 database connections, and worker 0 one more for each background job: schedules, webhooks and email. Webhooks have a job of their own, so an endpoint that never answers does not make a scheduled page late. Deliveries are forgotten after a month. On `SIGTERM` the CMS asks every worker to finish the requests it holds and waits up to 10 seconds.

Each worker answers reads on one thread. Saves and every other change, sign-ins, media uploads and downloads, and admin screens that go through a whole site, such as the page list and search, run on three more. So a change waiting for another one, a 10 MB file, or an editor's work on a site with many pages does not hold up visitors. Changes happen one at a time across the CMS; one that has waited 15 seconds for its turn gives up and asks the person to try again. These threads share the worker's 4 database connections. A thread gives the memory of a large file back when it is done, because the image sets `MALLOC_MMAP_THRESHOLD_` and `MALLOC_TRIM_THRESHOLD_`. Set both to `1048576` when you run the program without the image, or four workers keep about 650 MB after many 10 MB uploads. Handing requests to them uses Blood's slightly slower server loop, which costs about 2% of cached read throughput at 4 workers.

One more worker, numbered after the others, answers no requests. It reads each uploaded image and makes its smaller versions, one image at a time, and rests twice as long as each took, so the first start after an update can go through a large library without slowing the site. A 12-megapixel phone photo takes about 13 seconds of work and a 24-megapixel one about 5, because it gets no version as wide as itself. The worker's memory grows to about 150 MB for the first, and to at most about 200 MB for the largest images it accepts, such as a 25-megapixel PNG; larger ones keep only the original. An update that changes how versions are made has every image go through this again, and the old versions are served until then. An image that stops the worker is left as it is after three tries. Until a version exists, requests for it get the original.

More workers than CPU cores gain nothing. Set `SITEGORE_WORKERS=1` on a machine with one core.

## The image

The image takes about 60 MB: the two programs, the admin's CSS and scripts in `/app/assets`, glibc and CA certificates from Google's distroless base, and BusyBox for the health check. It runs as the unprivileged `nonroot` user (uid 65532) and checks `GET /health` on `$PORT` every 30 seconds. `/health` answers 200 only when the database answers.

The build installs Blood 0.0.23 with `scripts/install-blood`, which checks the release archive and Blood's installer against SHA-256 hashes kept in this repository, not against checksums downloaded beside them.

The machine that builds the image needs an x86-64 CPU with AVX2 (Intel Haswell, AMD Zen or newer) or an arm64 CPU, because the Blood compiler needs one. The programs in the image run on any x86-64 CPU: Blood builds for AVX2 by default, and such a program dies with "illegal instruction" on an older CPU, so the Dockerfile builds with `BLOOD_CPU=generic`. To build for AVX2 machines only:

```sh
docker build --build-arg BLOOD_CPU=x86-64-v3 .
```

## What is not Blood

- **PostgreSQL** stores the data. Blood has a PostgreSQL client but no MySQL one, which BaddieCore uses.
- **`cms/assets/admin.js`** does what only a browser can: saving while you type, rich text, dragging, uploads and the preview. The forms themselves come from Blood and post without it.
- **`cms/assets/bridge.js`** runs in the site's preview page, where it lets an editor type and shows the component tools. It sends every change to the editor, which saves it.
- **`js/`** has the kit and examples for JavaScript sites. `kit/` is the Blood version.
- **CSS**, and shell, YAML and TypeScript for installing and deploying. `scripts/orb-gateway.mjs` is a small Node proxy for Amp orbs only.
