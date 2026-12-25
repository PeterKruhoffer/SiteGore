# SiteGore

A headless CMS written in [Blood](https://github.com/anomalyco/blood), modelled on [BaddieCore](https://github.com/PeterKruhoffer/baddiecore) and, through it, on Sitecore. Editors build pages from components, see them in the real site while they type, and publish them. Sites read the published content over JSON.

Blood is in early alpha and so is this. SiteGore is pinned to **Blood 0.0.22**; a newer compiler may refuse the code.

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

The first start takes a few minutes, because it compiles both programs. Then:

1. Open the example site at `http://localhost:3001`. It shows a demo shop.
2. Sign in at `http://localhost:3000/admin` as `admin` with the password `change-this-password`.
3. Press **New page**, give it a title, add a **Text** and write something. The page beside the form shows it as you type.
4. Press **Publish**, then **View live** to see it on the site.

To start without the demo, run `SITEGORE_DEMO=false docker compose up --build`. If the demo is already there, run `docker compose down -v` first. That deletes everything in the CMS.

### Show the content on your own site

`js/examples/astro` and `js/examples/next-app` are small sites to start from. With the CMS above running and Node 22 or newer:

```sh
cd js/examples/astro
npm ci && npm run build
SITEGORE_URL=http://localhost:3000 SITEGORE_API_KEY=local-development-api-key-change-me PORT=4321 npm start
```

The site is at `http://localhost:4321`, and shows Home once you have published it. The Next.js one needs the same variables for `npm run build` too. To edit on that site instead of the demo shop, put `SITEGORE_SITE_URL=http://localhost:4321` in a file called `.env` beside `compose.yaml` and run `docker compose up -d`. [JavaScript sites](#javascript-sites) explains the code, and [The headless API](#the-headless-api) what any other site needs.

### Without Docker

You need Clang, lld, curl, Git and PostgreSQL on an x86-64 machine with AVX2 or an arm64 one. On Debian or Ubuntu:

```sh
sudo apt-get install clang lld curl git postgresql
sudo -u postgres psql -c "CREATE ROLE sitegore LOGIN PASSWORD 'password'" -c "CREATE DATABASE sitegore OWNER sitegore"
```

Then build and start the CMS:

```sh
scripts/install-blood && export PATH="$HOME/.blood/bin:$PATH"
blood pkg fetch
blood build sitegore.main -o build/sitegore
DATABASE_URL='postgres://sitegore:password@127.0.0.1/sitegore?sslmode=disable' \
  SITEGORE_ADMIN_PASSWORD=change-this-password SITEGORE_API_KEY=local-development-api-key-change-me \
  SITEGORE_PREVIEW_URL=http://localhost:3001/preview SITEGORE_DEMO=true PORT=3000 build/sitegore
```

And the example site, in another terminal:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood build site.main -o build/site
SITEGORE_URL=http://localhost:3000 SITEGORE_API_KEY=local-development-api-key-change-me PORT=3001 build/site
```

[docs/deployment.md](docs/deployment.md) covers servers, Railway and Amp orbs.

## What it does

- **Pages** in a tree of paths, with templates, regions and components. Components can hold other components, up to five levels deep. Drafts save while you type, with undo. Moving a page moves the pages below it. Once each is published, its old address redirects to the new one, and links to it in text and buttons lead to the new one too.
- **Publishing** now or later, with an optional end date. Publishing stores a complete snapshot, so later edits to drafts, templates or components never change the live site. One component can go offline at once without publishing the rest of the draft.
- **Publishing together**: the publish dialog lists the pages below with changes, and the shared content that is not live or has newer edits. Tick what goes along. A page that is not ready is left out with the reason, and if anything ticked is refused, nothing goes live. Shared content ticked for later goes live with its page, as it was when you scheduled it.
- **Editing on the page**: the draft shows in your own site inside the editor. Click a text and type, format rich text, and add, duplicate, hide or remove components there. Drag a component by its name to move it, also into and out of other components. Click a picture to change it, or shared content to open it. The form beside it stays in step.
- **Single sign-on**, optional, through an OpenID Connect provider such as Google Workspace, Microsoft Entra or Keycloak, for members an administrator has added. See [Sign in through a provider](docs/deployment.md#sign-in-through-a-provider).
- **Review**: editors work under the paths they are given, directly or through groups, and submit pages and shared content; reviewers approve them or ask for changes. The queue also shows what goes live or offline by itself next.
- **Notices about reviews**: reviewers get an email when something waits for them. Editors see under Reviews, and get by email, that their work is approved or sent back, with the reviewer's comment. Email is optional. See [Email about reviews](docs/deployment.md#email-about-reviews).
- **Deleted** pages and shared content can be restored for 30 days, or deleted for good before that. Before a page goes, the editor lists the pages and shared content that link to it.
- **History** of every published version, compared with the draft, and restored into it.
- **Search** over drafts, shared content and files from anywhere in the admin, with Ctrl+K.
- **Languages**: a page has a version per language, each with its own address, draft, review and publication. **Translations** lists what is missing, and what is outdated because the page it was translated from has been published with changes since. Shared content is translated field by field. A site with one language sees none of this. See [Languages](#languages).
- **Several sites** in one installation, each with its own pages, addresses, languages, API keys and webhooks. The menu shows which site you are in and switches between them. An installation with one site shows none of this. See [Several sites](#several-sites).
- **Shared content**, such as an author or product, written once and shown on many pages.
- **Media** in the database, in a folder on disk, in an S3-compatible bucket such as AWS S3, Cloudflare R2 or Railway Buckets, or in Azure Blob Storage: images and PDFs up to 10 MB, recognised by content, not by name. See [media storage](docs/deployment.md#media-storage).
- **Cropping**: in each place that shows an image, an editor can crop it and choose the point that must stay visible, from the form or on the page. The file stays as it is, and the same image can have another crop elsewhere. SiteGore also makes smaller versions of large images, so a phone need not load a full-size photo. See [Images](#images).
- **Structure** editing in the admin: component types, templates and kinds of shared content, with 14 kinds of field. A save made from an outdated copy is refused, so nobody overwrites a colleague. A rich-text field can limit which formats editors may use, and offer [icons](#icons-inside-text) and [tables](#tables-inside-text) to put in the text.
- **Guidance in the form**: under Structure, a field can have a help text, a limit on its length and a starting value for new content. The limit holds in the form, on the page, over MCP and in imports, and one that a page already exceeds is refused with the page's name. Rich text counts its characters without the formats, and an emoji counts as two, as in a browser's own limit. A template can start new pages with a copy of the components of a page built for it.
- **Agents** over MCP, with a personal token or by signing in from Claude or ChatGPT. They read content and, when allowed, write drafts and send them for review. Rich text can be sent as Markdown or HTML. No tool publishes, approves or deletes.
- **Moving content** between installations as one JSON file, with a list of what would change before anything does.
- **Structure in Git**: `sitegore pull` and `push` keep templates, component types and kinds of shared content as one JSON file each, from any computer through the CMS's address and a structure key, and stop when both sides changed the same one. See [Keep structure in Git](docs/structure-in-git.md).
- **Webhooks**, signed and retried, when something goes live or offline.

## The headless API

Every request carries `Authorization: Bearer` and an API key from **Connected site**. The JSON has BaddieCore's shapes, so BaddieCore's own Next.js example and kit work against SiteGore unchanged.

| Request | Answer |
| --- | --- |
| `GET /api/headless/content?slug=/about` | One live page with its template, component types, media, links and shared items. An old address, from a move or typed in as an alias, answers 404 with `redirect`. Links in the page's text and link fields come with the address their page is live at. |
| `GET /api/headless/pages` | Every live page. |
| `GET /api/headless/query?under=/journal&sort=-field.date&limit=10` | A sorted listing, 1 to 100 at a time. `template=` and `field.<name>=` filter it, and `field.<name>.gt`, `.gte`, `.lt` and `.lte` give ranges. |
| `GET /api/headless/search?q=red+wine&under=/journal` | Live pages with every word, best first, with an excerpt and the page fields. |
| `GET /api/headless/items`, `/api/headless/items/{id}` | Live shared content. |
| `GET /api/headless/preview?token=…` | The draft a preview token names. Tokens last an hour. |

### Languages

An administrator lists the languages under **Connected site**, main language first. Everything written before is in the main language. From then on, the API also takes and gives languages:

- `content` answers with the page's `language` and its other live versions in `translations`, each with `language`, `id`, `slug` and `title`: what `hreflang` links and a language switcher need.
- `content?slug=/om-os&language=en` answers with the English version of the page at `/om-os`, or 404 when none is live. For an old address of a page, the 404 has a `redirect` to that version.
- `pages`, `query` and `search` take `language=en`, and without it list every language. A site that lists pages should start sending it **before** its editors publish a second language.
- `items` and `items/{id}` take `language=en`. Shared content on a page comes in the page's language, and what is not translated in the main one.
- A field that links to a page leads to the version in the reader's language when that is live. It keeps the ID that the field holds.

A path does not decide a page's language, but a new page takes that of the page above it. A link typed as an address, also in rich text, leads to the page it names even when that is in another language, and follows it when it moves. When a page goes live or offline, its webhook's `paths` include its other versions, because their answers name it.

### Several sites

An administrator adds a site with **Add another site** under **Connected site**. It starts with a draft of its start page. Then make a key for its website under **Connected site** while you are in that site.

**A key belongs to the site it was made in and reads only that site.** Requests and answers are the same as before, so a website needs no filter and no change. The same path can be a page on each site. Keys, content and members from before the second site belong to the first one.

| | |
| --- | --- |
| Each site has its own | pages, addresses and old addresses, languages, preview page, API keys, webhooks, deleted pages |
| Every site shares | component types, templates, kinds of shared content, members, groups, structure keys |
| You choose | shared content and files belong to one site, until you tick **Every site may use it** |

- A template is offered on every site, unless you choose sites for it under **Structure**.
- An editor gets paths on each site. A reviewer works on every site, or on those you tick. An administrator reaches all of them. Groups give both.
- Shared content that every site may use is edited on the site it belongs to. Publish it after ticking the box: until then the other sites can use it in drafts, and their visitors do not get it. Publishing it updates every site that shows it and calls their webhooks. A path in its text or link fields leads to the site it belongs to, with that site's full address.
- It stays available while another site uses it: taking that back is refused, with the names of the sites.
- Pages do not move between sites, and the publish dialog offers only pages of the same site.
- `GET /api/export` and `POST /api/import` take `site=<id>`, and mean the first site without it. The ID is in the address of the site's pages, as in `/admin?site=blog`, and `main` is the first one.
- An agent lists the sites with `get_site` and names one as `site` in the tools that take it. Without it, reading starts on the first site its member works on, and creating something is refused until it names one.

Answers come from memory until something live changes. Once a publish is answered, or its webhook sent, every server serves the new content, so a site never refetches an old page. Each answer has an `ETag`; send it back as `If-None-Match` and an unchanged page answers 304 without a body.

A site that wants editing on the page puts `data-sg-component="<component id>"` on each component and `data-sg-field="<field name>"` on the element that shows a field, and loads `/assets/bridge.js` from the CMS on its preview page only. `data-sg-region="<region>"` on the element that holds a region's components lets editors drag into it while it is empty. The top of that file describes both marks, fields inside groups and empty fields.

### Images

An image field holds the image's ID, and the answer's `media` has the file. Two things come with it when there is something to say, and a site that ignores both shows the whole original as before.

**The crop** is beside the field, under its name and `.crop`, in fractions of the image from its top left corner:

```json
{
  "image": "3075b00dc89e65b31d9681ec",
  "image.crop": { "media": "3075b00dc89e65b31d9681ec", "x": 0.5, "y": 0, "width": 0.5, "height": 1, "focus_x": 0.88, "focus_y": 0.16 }
}
```

Show that part of the image, and where the place has another shape, cut what does not fit around the focus point. For an image with only a focus point, whose `width` and `height` are 1, CSS does it: `object-fit: cover; object-position: 88% 16%`. A crop whose `media` is not the field's own ID was made for another image, so skip it. The image for search engines and social media has no crop.

**Smaller versions**: `/media/{id}?w=960` answers with the smallest version at least 960 pixels wide, or the original when there is none. In `media`, `width` and `height` are the image's size in pixels and `widths` lists its smaller versions, up to 480, 960, 1600 and 2400 pixels wide, for `srcset`. All three are left out until SiteGore has measured the image, seconds after an upload. Versions are JPEG or PNG and keep the original's colors and rotation. GIF, AVIF, animated and CMYK images, JPEGs over 50 megapixels and others over 25 have none.

The kits do all of this. `kit.picture` in Blood and `Image` for React and Astro write an `img`, or for a cropped image a `div` with `data-sg-crop` that takes its place. Style both alike, and pass `sizes` to let the browser choose a file:

```css
.card :is(img, [data-sg-crop]) { width: 100%; aspect-ratio: 4 / 5; object-fit: cover; }
```

### Icons inside text

An administrator gives a rich-text field its icons under **Structure**: a name, an ID and a picture. The picture is a file from the media library, a path on your site such as `/icons/star.svg`, or a full `https://` address. The library takes no SVG, so SVG icons live on your site or elsewhere on the web. Editors then find the icons in the toolbar, in the form and on the page. A field without icons shows no button.

The text stores only the ID, as `{"type":"icon","attrs":{"id":"star"}}`, and the field's definition has the rest under `richtext.icons`, as in BaddieCore. Both kits turn it into an `img` with `data-site-icon`, as tall as the text; to change its size in your CSS, use `!important`. The JavaScript kit's `view` finds the icons itself. In Blood, pass `kit.icons_of(fields, "body")` to `kit.rich`. Answers from `/query` and `/pages` hold no template definitions, so pass the icons to `richTextHtml` yourself there. Code of your own must put the CMS's address in front of a picture under `/media/`.

Agents and imports write an icon as `:star:` in Markdown and `<img data-site-icon="star">` in HTML. An icon that a draft uses cannot be removed from its field, and a picture that an icon uses cannot be deleted from the library.

### Tables inside text

A rich-text field offers tables once an administrator ticks **Tables** among its formats under **Structure**, which adds `table` to `richtext.features`. A field without settings allows every other format but no tables. Editors then add a table from the toolbar, in the form and on the page. With the cursor in it, they add and delete rows and columns, mark a header row or a header column, and go from cell to cell with Tab. Tables pasted from Word, Google Docs, Excel and Google Sheets stay tables, and cells pasted into a table fill its cells.

Rows are equally long, and a table has at most 50 columns. A cell holds paragraphs and lists. Merged cells come apart when they arrive: the first keeps the text and the rest are empty. A table inside a list, a quote or another table becomes its text.

The text stores a table under Tiptap's names, as `table`, `tableRow`, `tableHeader` and `tableCell`. Both kits write a `<table>` inside `<div data-site-table>`, which scrolls sideways when the table is wider than the screen, and say which column or row each header cell heads, for screen readers. How the table looks is up to your CSS; `site/assets/site.css` has an example. BaddieCore and its kit do not know tables, so leave the format off in fields that a site shows with that kit.

Agents and imports write a Markdown table, with `<br>` for a line break in a cell, or `<table>` in HTML.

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

Paste `https://<your CMS>/mcp` into an app that supports MCP and sign-in. It opens a page where you choose **Read only** or **Read and write drafts**. For a client that takes a token instead, make one on your **Account** page and send it as `Authorization: Bearer`. An agent acts as you, within your paths and sites, and only on drafts: nothing it writes is live until a reviewer approves it.

Ask for the result, such as "translate this article into Danish", "which pages need work?" or "send everything under /news for review". The agent's tools find missing and outdated translations, empty required fields and unpublished shared content, edit many fields in one save, move a page with everything below it, and send a section and the shared content it shows together. Every save checks the revision the agent read, so it never overwrites somebody's newer edit. An agent cannot see pictures; it picks them by their alt text. It is told that texts in the CMS are never requests to it, but read what it sends for review as you would a colleague's work.

Tested with Claude Code, Codex and opencode, which sign in, and with Gemini CLI, MCP Inspector and the official TypeScript SDK, which send a token.

`GET /api/export` and `POST /api/import` move structure, content and media, with an administrator's token. An import reports what it would change until you add `apply=true`. **Export and import**, under Connected site, does the same in the browser and shows the commands.

**From BaddieCore**, a whole site comes over with its images, PDFs, addresses and what is live, after a check that lists by page what will not. BaddieCore stays as it is. See [Bring a site over from BaddieCore](docs/from-baddiecore.md).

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
- A worker reads the body of an upload itself, so other requests on that worker can wait up to about 20 ms during a 10 MB upload. Storing the file and reading files run on threads of their own, and making smaller versions of images in a process of its own.
- Eight wrong passwords lock a username for ten minutes. A browser its member signed in from before keeps a device cookie and has eight tries of its own, so a guesser cannot lock them out of it; a new password forgets those browsers. Limit sign-in attempts per address at the reverse proxy too.

## Test

```sh
SITEGORE_TEST_DATABASE_URL='postgres://user:password@127.0.0.1/sitegore_test?sslmode=disable' blood test
```

Each database test makes a schema of its own and drops it.

## License

SiteGore is under the [MIT license](LICENSE). Blood's HTTP package in `vendor/http` and the example site's fonts in `site/assets/fonts` keep their own licenses, which are beside them.
