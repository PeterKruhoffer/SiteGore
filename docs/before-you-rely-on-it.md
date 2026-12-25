# Before you rely on it

[Back to README](../README.md)

SiteGore works and is tested, but it is young, and so is the language it is written in. Try it on something you can afford to lose for a day. If you use it for a real site, [back up the database](back-up-and-upgrade.md) every night and before every upgrade.

## Blood is an early alpha

- **A new version of Blood may refuse SiteGore's code.** SiteGore is pinned to Blood 0.0.22, which the build downloads and checks by its hash. If Blood changes course or stops, somebody has to carry SiteGore along or stay on that version.
- **Nobody outside the Blood project has audited its cryptography.** It protects passwords (Argon2id), TLS connections, and single sign-on (RSA and ECDSA).
- **A bug such as a number overflow stops a whole process**, not one request. The CMS runs several and starts a stopped one again at once, so the requests that one was answering fail and the others go on. See [Workers](how-it-runs.md#workers).
- **SiteGore carries its own copy of Blood's HTTP package**, with a higher limit for headers, because Blood has no setting for it. Fixes to Blood's package reach SiteGore only when somebody copies them.

## What it cannot connect to

- Servers that offer only TLS 1.2. This is about mail servers, sign-in providers, storage and the addresses that webhooks call. Blood's TLS speaks TLS 1.3 only.
- Addresses with IPv6 only. The database, too, must be reachable over IPv4.
- A PostgreSQL server that uses a certificate from its own authority. Hence `sslmode=disable` in the examples, which is for a private network or the same machine.

## Not tried yet

These are built, and tested against stand-ins or not at all:

| What | How far it is tested |
| --- | --- |
| AWS S3, Cloudflare R2 and Railway Buckets | A simulated store |
| Azure Blob Storage | Microsoft's emulator, Azurite |
| Signing in through Google or Microsoft | Keycloak |
| The Claude and ChatGPT apps | [Other apps for agents](ai-agents.md) |
| Pasting from Word and Google Docs | Imitated clipboard content |
| Editing on a real phone or tablet | A browser window of that size |
| Docker Desktop on a Mac or Windows | Docker on Linux |

If you try one of them, please [say how it went](https://github.com/PeterKruhoffer/SiteGore/issues).

## Limits by design

- There is no built-in website. You always need one that reads the API, such as [the examples](../js/examples).
- Files can be 10 MB each: images and PDFs, no SVG and no video.
- Changes happen one at a time across the CMS. Reading does not wait for them.
- Sending a 10 MB file can hold up other requests in the same process for about 20 ms.
- Eight wrong passwords lock a username for ten minutes. Somebody who guesses cannot lock you out of a browser you have signed in from before, because it has eight tries of its own.
