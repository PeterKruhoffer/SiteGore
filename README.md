# SiteGore

A headless CMS written in [Blood](https://github.com/anomalyco/blood), modelled on [BaddieCore](https://github.com/PeterKruhoffer/baddiecore) and, through it, on Sitecore. Editors build pages from components, see them in the real site while they type, and publish them. Sites read the published content over JSON.

Blood is in early alpha and so is this. SiteGore is pinned to **Blood 0.0.19**; a newer compiler may refuse the code.

| Folder | What it is |
| --- | --- |
| `cms/` | The CMS: admin, publishing, headless API, webhooks. Stores everything in PostgreSQL. |
| `site/` | An example website, Claret & Co., that shows what the CMS publishes. |
| `kit/` | What the two share, and what another Blood site would use: API types, a client, rich text. |

## Run it

With Docker, from a checkout:

```sh
docker compose up --build
```

The admin is at `http://localhost:3000/admin` (`admin` / `change-this-password`) and the site at `http://localhost:3001`.

Without Docker, you need Clang, lld and PostgreSQL:

```sh
scripts/install-blood && export PATH="$HOME/.blood/bin:$PATH"
blood build sitegore.main -o build/sitegore
DATABASE_URL='postgres://user:password@127.0.0.1/sitegore?sslmode=disable' \
  SITEGORE_ADMIN_PASSWORD='ten characters or more' SITEGORE_API_KEY='24 characters or more, for the site' \
  SITEGORE_PREVIEW_URL=http://localhost:4000/preview SITEGORE_DEMO=true PORT=3000 build/sitegore
```

```sh
blood build site.main -o build/site
SITEGORE_URL=http://localhost:3000 SITEGORE_API_KEY='the same key' PORT=4000 build/site
```

[docs/deployment.md](docs/deployment.md) covers servers, Railway and Amp orbs.

## What it does

- **Pages** in a tree of paths, with templates, regions and components. Components can hold other components, up to five levels deep. Drafts save while you type, with undo. Moving a page moves the pages below it, and old addresses can redirect.
- **Publishing** now or later, with an optional end date. Publishing stores a complete snapshot, so later edits to drafts, templates or components never change the live site. One component can go offline at once without publishing the rest of the draft.
- **Editing on the page**: the draft shows in your own site inside the editor. Click a text and type, format rich text, and add, duplicate, hide or remove components there. Drag a component by its name to move it, also into and out of other components. Click a picture to change it, or shared content to open it. The form beside it stays in step.
- **Single sign-on**, optional, through an OpenID Connect provider such as Google Workspace, Microsoft Entra or Keycloak, for members an administrator has added. See [Sign in through a provider](docs/deployment.md#sign-in-through-a-provider).
- **Review**: editors work under the paths they are given, directly or through groups, and submit pages and shared content; reviewers approve them or ask for changes. The queue also shows what goes live or offline by itself next.
- **Deleted** pages and shared content can be restored for 30 days.
- **History** of every published version, compared with the draft, and restored into it.
- **Search** over drafts, shared content and files from anywhere in the admin, with Ctrl+K.
- **Shared content**, such as an author or product, written once and shown on many pages.
- **Media** in the database, or in an S3-compatible bucket such as AWS S3, Cloudflare R2 or Railway Buckets: images and PDFs up to 10 MB, recognised by content, not by name. See [media storage](docs/deployment.md#media-storage).
- **Structure** editing in the admin: component types, templates and kinds of shared content, with 14 kinds of field. A save made from an outdated copy is refused, so nobody overwrites a colleague. A rich-text field can limit which formats editors may use.
- **Agents** over MCP, with a personal token or by signing in from Claude or ChatGPT. They read content and, when allowed, write drafts and send them for review. Rich text can be sent as Markdown or HTML. No tool publishes, approves or deletes.
- **Moving content** between installations as one JSON file, with a list of what would change before anything does.
- **Structure in Git**: `sitegore pull` and `push` keep templates, component types and kinds of shared content as one JSON file each, from any computer through the CMS's address and a structure key, and stop when both sides changed the same one. See [Keep structure in Git](docs/structure-in-git.md).
- **Webhooks**, signed and retried, when something goes live or offline.

## The headless API

Every request carries `Authorization: Bearer` and an API key from **Connected site**. The JSON has BaddieCore's shapes, so BaddieCore's own Next.js example and kit work against SiteGore unchanged.

| Request | Answer |
| --- | --- |
| `GET /api/headless/content?slug=/about` | One live page with its template, component types, media, links and shared items. An old address answers 404 with `redirect`. |
| `GET /api/headless/pages` | Every live page. |
| `GET /api/headless/query?under=/journal&sort=-field.date&limit=10` | A sorted listing, 1 to 100 at a time. `template=` and `field.<name>=` filter it, and `field.<name>.gt`, `.gte`, `.lt` and `.lte` give ranges. |
| `GET /api/headless/search?q=red+wine&under=/journal` | Live pages with every word, best first, with an excerpt and the page fields. |
| `GET /api/headless/items`, `/api/headless/items/{id}` | Live shared content. |
| `GET /api/headless/preview?token=…` | The draft a preview token names. Tokens last an hour. |

Answers come from memory until something live changes. Once a publish is answered, or its webhook sent, every server serves the new content, so a site never refetches an old page. Each answer has an `ETag`; send it back as `If-None-Match` and an unchanged page answers 304 without a body.

A site that wants editing on the page puts `data-sg-component="<component id>"` on each component and `data-sg-field="<field name>"` on the element that shows a field, and loads `/assets/bridge.js` from the CMS on its preview page only. `data-sg-region="<region>"` on the element that holds a region's components lets editors drag into it while it is empty. The top of that file describes both marks, fields inside groups and empty fields.

### JavaScript sites

`js/kit` (`@sitegore/kit`) does the same for a React, Next.js or Astro site, with no dependencies of its own. `createClient` reads the API on the server, and `view(content, { publicUrl })` reads fields, media, links, group entries and shared items, and gives the marks above only when the content is a preview. `richTextHtml` writes the same safe HTML as the Blood kit. `@sitegore/kit/react` and `@sitegore/kit/astro/*.astro` wrap it as `Component`, `Region`, `Text`, `RichText`, `Image`, `File`, `Item` and `Bridge`; the React ones are server components.

```jsx
const content = await cms.preview(token);
const v = view(content, { publicUrl: process.env.SITEGORE_PUBLIC_URL });
<Region view={v} name="main">{(c) => (
  <Component view={v} component={c}><Text view={v} source={c} field="title" as="h2" /></Component>
)}</Region>
<Bridge view={v} />
```

`js/examples/next-app` (App Router) and `js/examples/astro` show every page and a preview page at `/preview`, with the headers that let only the CMS frame it. Run one with `SITEGORE_URL`, `SITEGORE_PUBLIC_URL` and `SITEGORE_API_KEY`, and set `SITEGORE_PREVIEW_URL` on the CMS to its `/preview`. In an orb, `SITE_PORT=<its port>` on `scripts/orb-gateway.mjs` puts it at the editor's address in place of the Blood site. `node --test js/kit/sitegore.test.js` tests the kit.

A site can also register its component types from its own code: `PUT /api/headless/component-types/{id}` with a key that has that right.

## Agents and scripts

Paste `https://<your CMS>/mcp` into an app that supports MCP and sign-in. It opens a page where you choose **Read only** or **Read and write drafts**. For a client that takes a token instead, make one on your **Account** page and send it as `Authorization: Bearer`. An agent acts as you, within your paths.

`GET /api/export` and `POST /api/import` move structure, content and media, with an administrator's token. An import reports what it would change until you add `apply=true`. **Export and import**, under Connected site, does the same in the browser and shows the commands.

## What is not Blood

- **PostgreSQL** stores the data. Blood has a PostgreSQL client but no MySQL one, which BaddieCore uses.
- **`cms/assets/admin.js`** does what only a browser can: saving while you type, rich text, dragging, uploads and the preview. The forms themselves come from Blood and post without it.
- **`cms/assets/bridge.js`** runs in the site's preview page, where it lets an editor type and shows the component tools. It sends every change to the editor, which saves it.
- **`js/`**: the kit and examples for JavaScript sites, which are JavaScript by nature. `kit/` is the Blood version.
- **CSS**, and shell, YAML and TypeScript for installing and deploying. `scripts/orb-gateway.mjs` is a small Node proxy for Amp orbs only.

## Know before you rely on it

- Blood's cryptography, including TLS, the Argon2id behind passwords and the RSA and ECDSA checks of a provider's ID tokens, has had no outside audit. Blood's TLS speaks TLS 1.3 only, so a provider that offers only TLS 1.2 cannot be used.
- A runtime error in Blood, such as an integer overflow, ends the process instead of one request. The CMS serves from several worker processes and starts one again when it stops, so such a bug fails the requests that worker holds, not the CMS. See [Workers](docs/deployment.md#workers).
- SiteGore builds with a copy of Blood's HTTP package that accepts up to 100 header lines and 32 KiB of headers per request, instead of 32 lines and 8 KiB. See `vendor/http/PATCHES.md`.
- Blood's PostgreSQL client connects over IPv4 only and refuses a certificate it cannot verify, hence `sslmode=disable` on private networks.
- A worker reads the body of an upload itself, so other requests on that worker can wait up to about 20 ms during a 10 MB upload. Storing the file and reading files run on threads of their own.
- Eight wrong passwords lock a username for ten minutes. A browser its member signed in from before keeps a device cookie and has eight tries of its own, so a guesser cannot lock them out of it; a new password forgets those browsers. Limit sign-in attempts per address at the reverse proxy too.

## Test

```sh
SITEGORE_TEST_DATABASE_URL='postgres://user:password@127.0.0.1/sitegore_test?sslmode=disable' blood test
```

Each database test makes a schema of its own and drops it.
