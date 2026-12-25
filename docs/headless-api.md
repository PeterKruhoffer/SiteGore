# The headless API

[Back to README](../README.md)

This is the reference for developers whose website reads SiteGore over HTTP. With Next.js, Astro or React, [the kit](connect-a-website.md) does all of it for you. For a site in Blood, `kit/` does the same, and `site/` shows how.

## Ask for a page

Every request carries an API key from **Connected site → API keys**. Send it from your server, never from a browser:

```sh
curl -H "Authorization: Bearer $SITEGORE_API_KEY" "$SITEGORE_URL/api/headless/content?slug=/"
```

The answer has all it takes to draw the page. Shortened:

```json
{
  "page": {
    "id": "home", "title": "Home", "slug": "/", "template_id": "standard",
    "components": [
      { "id": "f4cbf4dacf70", "type_id": "event", "region": "main",
        "fields": { "title": "Open house", "starts": "2027-01-15", "picture": "c0135184fc43d67d6a10714a" } }
    ],
    "seo": { "title": "", "description": "", "image": null },
    "fields": {}
  },
  "template": { "id": "standard", "name": "Standard page", "regions": [{ "name": "main" }], "fields": [] },
  "component_types": [{ "id": "event", "name": "Event", "fields": [] }],
  "media": [{ "id": "c0135184fc43d67d6a10714a", "filename": "photo.jpg", "content_type": "image/jpeg", "alt": "", "width": 1600, "height": 1000, "widths": [480, 960, 1600] }],
  "links": [],
  "items": []
}
```

A component inside another one names it as `parent`, and its `region` is then one of that component's. A field that holds an image, a page or shared content has its ID, and `media`, `links` and `items` have the rest. A file is at `/media/{id}` on the CMS, which needs no key. Rich text is a string of JSON, in the format of the Tiptap editor. Fields that nobody filled in may be left out.

The JSON has BaddieCore's shapes, so BaddieCore's own Next.js example and kit work against SiteGore unchanged.

## All requests

| Request | Answer |
| --- | --- |
| `GET /api/headless/content?slug=/about` | One live page with its template, component types, media, links and shared content. |
| `GET /api/headless/pages` | Every live page with its fields, without components. For menus and sitemaps. |
| `GET /api/headless/query?under=/journal&sort=-field.date&limit=10` | A sorted list of live pages. See [below](#lists-of-pages). |
| `GET /api/headless/search?q=red+wine&under=/journal` | Live pages that have every word, best first, with an excerpt and the page's fields. |
| `GET /api/headless/items`, `/api/headless/items/{id}` | Live shared content. |
| `GET /api/headless/preview?token=…` | The draft that a preview token names. Tokens last an hour. |
| `PUT /api/headless/component-types/{id}` | Adds or changes [a component type](#define-components-from-the-websites-code). |

What went wrong is in `error`. `401` means a wrong or missing key, and `404` that nothing is live there. When the page has moved, the 404 also has a `redirect` with the address to send the visitor to, as a permanent redirect. This covers the page's earlier addresses and those an editor added as aliases.

### Lists of pages

`query` and `items` take these, in any combination:

| Parameter | What it does |
| --- | --- |
| `parent=/journal` | Only pages directly below this one. Not for `items`. |
| `under=/journal` | Only pages at any depth below this one. Not for `items`. |
| `template=article`, or `type=author` for `items` | Only this template or kind. Repeat it for more. |
| `field.category=<value>` | Only where the field has this value. Repeat it for more. |
| `field.date.gte=2027-01-01` | A range, with `gt`, `gte`, `lt` or `lte`. |
| `sort=-field.date,title` | Order. A `-` in front turns it around. Empty values come last. Pages also sort by `slug`, and items by `name` instead of `title`. |
| `fields=teaser,date` | Only these fields. |
| `limit=10`, `offset=20` | 1 to 100 at a time, 20 when unset. The answer has the `total`. |
| `language=en` | Only this language. |

## Keep answers

The CMS answers from memory until something live changes, so most sites can ask on every visit. Once a publish is done, or its webhook sent, every request gets the new content.

Each answer has an `ETag`. Send it back as `If-None-Match`, and an unchanged page answers 304 without a body.

If your site keeps pages itself, add its address under **Connected site → Webhooks**. SiteGore then posts JSON there whenever something goes live or offline:

```json
{ "id": "…", "occurred_at": 1798168379, "event": "page.published", "page_id": "about", "revision": 8, "slug": "/about", "paths": ["/about"] }
```

`paths` has every address whose content changed. The events are `page.published`, `page.unpublished`, `item.published`, `item.unpublished` and `component.unpublished`. Answer with a 2xx status within 10 seconds, or SiteGore sends it again after 30 seconds, then later and later, ten times in all.

Check that a call came from SiteGore before you act on it. The secret was shown when you added the webhook:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

/** `body` is the request's text, before JSON.parse. */
export function isFromSiteGore(headers, body, secret) {
  const at = headers.get("X-Sitegore-Timestamp");
  const expected = "sha256=" + createHmac("sha256", secret).update(`${at}.${body}`).digest("hex");
  const sent = headers.get("X-Sitegore-Signature") ?? "";
  const recent = Math.abs(Date.now() / 1000 - Number(at)) < 300;
  return recent && sent.length === expected.length && timingSafeEqual(Buffer.from(sent), Buffer.from(expected));
}
```

`X-Sitegore-Delivery` is the same when a call is sent again.

## Editing on the page

The CMS opens your preview page as `/preview?token=…&slug=…` in a frame. The page asks for the draft with that token, draws it like a live page and allows only the CMS to frame it, with the header `Content-Security-Policy: frame-ancestors https://<your CMS>`.

A site that wants editing on the page puts `data-sg-component="<component id>"` on each component and `data-sg-field="<field name>"` on the element that shows a field, and loads `/assets/bridge.js` from the CMS on its preview page only. `data-sg-region="<region>"` on the element that holds a region's components lets editors drag into it while it is empty. The top of that file describes both marks, fields inside groups and empty fields.

## Define components from the website's code

A site can add the component types it draws itself, for example when it is deployed. Make a key under **Connected site → API keys** that may **Only register component types**, then:

```sh
curl -X PUT "$SITEGORE_URL/api/headless/component-types/event" \
  -H "Authorization: Bearer $SITEGORE_COMPONENTS_KEY" \
  --json '{
    "id": "event", "name": "Event", "description": "Something that happens on a day", "renderer": "external",
    "fields": [
      { "name": "title", "label": "Title", "kind": "text", "required": true, "max_length": 80 },
      { "name": "starts", "label": "Starts", "kind": "date" },
      { "name": "body", "label": "Body", "kind": "richtext" },
      { "name": "picture", "label": "Picture", "kind": "media", "help": "A wide one works best" }
    ]
  }'
```

It answers `201` for a new type and `200` for a changed one. A change that would break a draft is refused and changes nothing. An administrator then allows the type in a template's region under **Structure**.

The kinds are `text`, `textarea`, `richtext`, `url`, `media` (an image), `file`, `boolean`, `number`, `date`, `select` with `options`, `page`, `item` and `items` with `item_types`, and `group` with `fields` of its own.

To keep templates and shared content in code as well, use [structure in Git](structure-in-git.md).

## Languages

A site with one language can skip this. Otherwise an administrator lists the languages under **Connected site**, main language first. Everything written before is in the main language. From then on:

- `content` answers with the page's `language` and its other live versions in `translations`, each with `language`, `id`, `slug` and `title`: what `hreflang` links and a language switcher need.
- `content?slug=/om-os&language=en` answers with the English version of the page at `/om-os`, or 404 when none is live. For an old address of a page, the 404 has a `redirect` to that version.
- `pages`, `query` and `search` take `language=en`, and without it list every language. A site that lists pages should start sending it **before** its editors publish a second language.
- `items` and `items/{id}` take `language=en`. Shared content on a page comes in the page's language, and what is not translated in the main one.
- A field that links to a page leads to the version in the reader's language when that is live. It keeps the ID that the field holds.

A path does not decide a page's language, but a new page takes that of the page above it. A link typed as an address, also in rich text, leads to the page it names even when that is in another language, and follows it when it moves. When a page goes live or offline, its webhook's `paths` include its other versions, because their answers name it.

## Images

An image field holds the image's ID, and the answer's `media` has the file. Two more things can come with it, and a site that ignores both shows the whole original.

**The crop** is beside the field, under its name and `.crop`, in fractions of the image from its top left corner:

```json
{
  "image": "3075b00dc89e65b31d9681ec",
  "image.crop": { "media": "3075b00dc89e65b31d9681ec", "x": 0.5, "y": 0, "width": 0.5, "height": 1, "focus_x": 0.88, "focus_y": 0.16 }
}
```

Show that part of the image, and where the place has another shape, cut what does not fit around the focus point. For an image with only a focus point, whose `width` and `height` are 1, CSS does it: `object-fit: cover; object-position: 88% 16%`. A crop whose `media` is not the field's own ID was made for another image, so skip it. The image for search engines and social media has no crop.

**Smaller versions**: `/media/{id}?w=960` answers with the smallest version at least 960 pixels wide, or as wide as the image itself when that is narrower. When there is none, it answers with the original. In `media`, `width` and `height` are the image's size in pixels and `widths` lists its versions, up to 480, 960, 1600 and 2400 pixels wide, for `srcset`. When the last of them is the image's own width, that is a lighter file of the same size, so leave the original out of `srcset`. All three are left out until SiteGore has measured the image, seconds after an upload. Versions keep the original's colors and rotation. Those of a photo are lossy WebP, whether it was uploaded as JPEG, PNG or WebP. Those of a drawing or anything with transparency are WebP without loss or PNG, whichever is smaller. A photo version over 12.5 megapixels is JPEG. A version that would save less than a fifth of the original is left out. `/media/{id}` without `w` always answers with the file as it was uploaded. GIF, AVIF, animated and CMYK images, JPEGs over 50 megapixels and others over 25 have none.

The kits do all of this. `kit.picture` in Blood and `Image` for React and Astro write an `img`, or for a cropped image a `div` with `data-sg-crop` that takes its place. Style both alike, and pass `sizes` to let the browser choose a file:

```css
.card :is(img, [data-sg-crop]) { width: 100%; aspect-ratio: 4 / 5; object-fit: cover; }
```

## Icons in rich text

An administrator gives a rich-text field its icons under **Structure**: a name, an ID and a picture. The picture is a file from the media library, a path on your site such as `/icons/star.svg`, or a full `https://` address. The library takes no SVG, so SVG icons live on your site or elsewhere on the web. Editors then find the icons in the toolbar, in the form and on the page. A field without icons shows no button.

The text stores only the ID, as `{"type":"icon","attrs":{"id":"star"}}`, and the field's definition has the rest under `richtext.icons`, as in BaddieCore. Both kits turn it into an `img` with `data-site-icon`, as tall as the text; to change its size in your CSS, use `!important`. The JavaScript kit's `view` finds the icons itself. In Blood, pass `kit.icons_of(fields, "body")` to `kit.rich`. Answers from `/query` and `/pages` hold no template definitions, so pass the icons to `richTextHtml` yourself there. Code of your own must put the CMS's address in front of a picture under `/media/`.

Agents and imports write an icon as `:star:` in Markdown and `<img data-site-icon="star">` in HTML. An icon that a draft uses cannot be removed from its field, and a picture that an icon uses cannot be deleted from the library.

## Tables in rich text

A rich-text field offers tables once an administrator ticks **Tables** among its formats under **Structure**, which adds `table` to `richtext.features`. A field without settings allows every other format but no tables. Editors then add a table from the toolbar, in the form and on the page. With the cursor in it, they add and delete rows and columns, mark a header row or a header column, and go from cell to cell with Tab. Tables pasted from Word, Google Docs, Excel and Google Sheets stay tables, and cells pasted into a table fill its cells.

Rows are equally long, and a table has at most 50 columns. A cell holds paragraphs and lists. Merged cells come apart when they arrive: the first keeps the text and the rest are empty. A table inside a list, a quote or another table becomes its text.

The text stores a table under Tiptap's names, as `table`, `tableRow`, `tableHeader` and `tableCell`. Both kits write a `<table>` inside `<div data-site-table>`, which scrolls sideways when the table is wider than the screen, and say which column or row each header cell heads, for screen readers. How the table looks is up to your CSS; `site/assets/site.css` has an example. BaddieCore and its kit do not know tables, so leave the format off in fields that a site shows with that kit.

Agents and imports write a Markdown table, with `<br>` for a line break in a cell, or `<table>` in HTML.
