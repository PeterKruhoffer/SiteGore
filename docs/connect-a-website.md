# Connect your own website

[Back to README](../README.md)

Your website asks SiteGore for published pages over JSON and decides itself how they look. This guide takes a new or existing Next.js or Astro site to the point where editors publish pages to it and edit them on the page. It takes about half an hour.

You need SiteGore [running on your machine](../README.md#try-it) and Node 22 or newer. Start SiteGore without the demo shop, because your site cannot draw the demo's components:

```sh
docker compose down -v      # only if the demo is there: this deletes everything in the CMS
echo SITEGORE_DEMO=false >> .env
docker compose up --build -d
```

To look at a finished site first, run one of the two in `js/examples`. They draw every component a new SiteGore starts with, and [their README](../js/examples/README.md) has the commands.

## 1. Install the kit

The kit reads the API, turns rich text into safe HTML and adds the marks that make editing on the page work. It is not on npm yet, so pack it from your SiteGore checkout and install the file:

```sh
# in your website's folder, with SiteGore checked out beside it
npm pack ../SiteGore/js/kit
npm install ./sitegore-kit-0.1.0.tgz
```

Commit the `.tgz` file, so that your build server can install it too. Do the same again after you upgrade SiteGore. Deleting `node_modules/@sitegore` first makes sure that npm takes the new file, whose version may be the same.

## 2. Tell the site where SiteGore is

Put this in `.env.local` for Next.js or `.env` for Astro, and keep the file out of Git:

```sh
SITEGORE_URL=http://localhost:3000
SITEGORE_API_KEY=local-development-api-key-change-me
```

That key is the one Compose sets on your own machine. Elsewhere, make one under **Connected site → API keys**. Only your server sends it, so never give it a name that starts with `NEXT_PUBLIC_` or `PUBLIC_`.

If your server and your visitors reach SiteGore at different addresses, also set `SITEGORE_PUBLIC_URL` to the visitors' one. Pictures and the preview use it.

## 3. Show the pages

### Next.js

This is for the App Router. Delete `app/page.tsx`, because SiteGore's pages now include the start page. A route of your own, such as `app/shop/page.tsx`, still wins over them.

`sitegore.ts`:

```ts
import { createClient } from "@sitegore/kit";

export const cms = createClient({ url: process.env.SITEGORE_URL!, key: process.env.SITEGORE_API_KEY! });
export const publicUrl = process.env.SITEGORE_PUBLIC_URL || process.env.SITEGORE_URL!;
```

`components/Page.tsx` draws a page. Each component type in SiteGore gets an entry in `renderers`, under its ID:

```tsx
import type { Component as Part, View } from "@sitegore/kit";
import { Component, Image, Region, RichText, Text } from "@sitegore/kit/react";

const renderers: Record<string, (props: { view: View; c: Part }) => React.ReactNode> = {
  text: ({ view, c }) => (
    <section>
      <Text view={view} source={c} field="title" as="h2" />
      <RichText view={view} source={c} field="body" />
    </section>
  ),
  event: ({ view, c }) => (
    <article>
      <Image view={view} source={c} field="picture" sizes="(min-width: 800px) 800px, 100vw" style={{ width: "100%" }} />
      <Text view={view} source={c} field="title" as="h2" />
      <Text view={view} source={c} field="starts" as="time" />
      <RichText view={view} source={c} field="body" />
    </article>
  ),
};

export function Page({ view }: { view: View }) {
  return (
    <main lang={view.content.language}>
      <h1>{view.content.page.title}</h1>
      {view.content.template.regions.map(({ name }) => (
        <Region key={name} view={view} name={name}>
          {(c) => {
            const Draw = renderers[c.type_id];
            return (
              <Component view={view} component={c}>
                {Draw ? <Draw view={view} c={c} /> : view.preview && <p>This site cannot show “{c.type_id}” yet.</p>}
              </Component>
            );
          }}
        </Region>
      ))}
    </main>
  );
}
```

`app/[[...slug]]/page.tsx` answers every address with the page that is live there:

```tsx
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { CmsError, view } from "@sitegore/kit";
import { Page } from "../../components/Page";
import { cms, publicUrl } from "../../sitegore";

// Ask SiteGore on every visit, so that a publish shows at once. It answers from memory.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug?: string[] }> };

const load = cache(async (path: string) => {
  try {
    return await cms.content(path);
  } catch (error) {
    // Only 404 means that nothing is live here. Anything else, such as a wrong key, is a real error.
    if (!(error instanceof CmsError) || error.status !== 404) throw error;
    if (error.redirect) permanentRedirect(error.redirect);
    notFound();
  }
});

const pathOf = async ({ params }: Props) => "/" + ((await params).slug ?? []).join("/");

export async function generateMetadata(props: Props) {
  const { page } = await load(await pathOf(props));
  return { title: page.seo.title || page.title, description: page.seo.description };
}

export default async function Live(props: Props) {
  return <Page view={view(await load(await pathOf(props)), { publicUrl })} />;
}
```

When the site cannot get its content, that page answers with status 500, so search engines and caches do not keep the error as the real page. `app/error.tsx` is what visitors see in the meantime:

```tsx
"use client";

export default function Failed() {
  return <p>The site cannot reach its content. Try again in a minute.</p>;
}
```

Do not add a `loading.tsx` or a `<Suspense>` around the page's content. Next.js then sends status 200 before it knows whether the content came, and cannot take it back.

`app/preview/page.tsx` shows a draft inside SiteGore's editor:

```tsx
import { notFound } from "next/navigation";
import { view } from "@sitegore/kit";
import { Bridge } from "@sitegore/kit/react";
import { Page } from "../../components/Page";
import { cms, publicUrl } from "../../sitegore";

export const dynamic = "force-dynamic";

export default async function Preview({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const content = await cms.preview((await searchParams).token ?? "").catch(() => notFound());
  const v = view(content, { publicUrl });
  return (
    <>
      <Page view={v} />
      <Bridge view={v} />
    </>
  );
}
```

`next.config.ts` lets SiteGore, and nobody else, show that preview in a frame:

```ts
import type { NextConfig } from "next";
import { previewHeaders } from "@sitegore/kit";

// Next.js reads this when it builds, so the build needs the settings too.
const headers = previewHeaders(process.env.SITEGORE_PUBLIC_URL || process.env.SITEGORE_URL!);

const config: NextConfig = {
  headers: async () => [{ source: "/preview", headers: Object.entries(headers).map(([key, value]) => ({ key, value })) }],
};
export default config;
```

Start it with `npx next dev -p 4000`. SiteGore has port 3000, which Next.js would otherwise take.

### Astro

Pages are drawn on each visit, so Astro needs a server adapter: run `npx astro add node --yes`, and set `output: "server"` in `astro.config.mjs`:

```js
import { defineConfig } from "astro/config";
import node from "@astrojs/node";

export default defineConfig({ output: "server", adapter: node({ mode: "standalone" }) });
```

Delete `src/pages/index.astro`, because SiteGore's pages now include the start page. A page of your own, such as `src/pages/shop.astro`, still wins over them.

`src/sitegore.ts`:

```ts
import { getSecret } from "astro:env/server";
import { createClient } from "@sitegore/kit";

export const cms = createClient({ url: getSecret("SITEGORE_URL")!, key: getSecret("SITEGORE_API_KEY")! });
export const publicUrl = getSecret("SITEGORE_PUBLIC_URL") || getSecret("SITEGORE_URL")!;
```

`src/components/Page.astro` draws a page. Each component type in SiteGore gets a line, under its ID:

```astro
---
import type { Component as Part, View } from "@sitegore/kit";
import Bridge from "@sitegore/kit/astro/Bridge.astro";
import Component from "@sitegore/kit/astro/Component.astro";
import Image from "@sitegore/kit/astro/Image.astro";
import Region from "@sitegore/kit/astro/Region.astro";
import RichText from "@sitegore/kit/astro/RichText.astro";
import Text from "@sitegore/kit/astro/Text.astro";

const { view } = Astro.props as { view: View };
const { page, template, language } = view.content;
---
<html lang={language ?? "en"}>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>{page.seo.title || page.title}</title>
    <meta name="description" content={page.seo.description} />
  </head>
  <body>
    <main>
      <h1>{page.title}</h1>
      {template.regions.map(({ name }) => (
        <Region view={view} name={name}>
          {(c: Part) => (
            <Component view={view} component={c}>
              {c.type_id === "text" ? (
                <section>
                  <Text view={view} source={c} field="title" as="h2" />
                  <RichText view={view} source={c} field="body" />
                </section>
              ) : c.type_id === "event" ? (
                <article>
                  <Image view={view} source={c} field="picture" sizes="(min-width: 800px) 800px, 100vw" style="width: 100%" />
                  <Text view={view} source={c} field="title" as="h2" />
                  <Text view={view} source={c} field="starts" as="time" />
                  <RichText view={view} source={c} field="body" />
                </article>
              ) : view.preview && <p>This site cannot show “{c.type_id}” yet.</p>}
            </Component>
          )}
        </Region>
      ))}
    </main>
    <Bridge view={view} />
  </body>
</html>
```

`src/pages/[...slug].astro` answers every address with the page that is live there:

```astro
---
import { CmsError, view } from "@sitegore/kit";
import Page from "../components/Page.astro";
import { cms, publicUrl } from "../sitegore";

let content;
try {
  content = await cms.content("/" + (Astro.params.slug ?? ""));
} catch (error) {
  // Only 404 means that nothing is live here. Anything else, such as a wrong key, is a real error.
  if (!(error instanceof CmsError) || error.status !== 404) throw error;
  if (error.redirect) return Astro.redirect(error.redirect, 301);
  return new Response("Not found", { status: 404 });
}
---
<Page view={view(content, { publicUrl })} />
```

`src/pages/preview.astro` shows a draft inside SiteGore's editor, and lets nobody else show it in a frame:

```astro
---
import { previewHeaders, view } from "@sitegore/kit";
import Page from "../components/Page.astro";
import { cms, publicUrl } from "../sitegore";

for (const [name, value] of Object.entries(previewHeaders(publicUrl))) Astro.response.headers.set(name, value);
const content = await cms.preview(Astro.url.searchParams.get("token") ?? "").catch(() => null);
if (!content) return new Response("This preview has expired", { status: 404 });
---
<Page view={view(content, { publicUrl })} />
```

Start it with `npx astro dev --port 4000`. A built site does not read `.env` by itself: start it with `node --env-file=.env dist/server/entry.mjs`, or set the variables where it runs.

## 4. Connect the editor

In SiteGore, sign in at `http://localhost:3000/admin`, open **Connected site**, set **Your site's preview page** to `http://localhost:4000/preview` and save.

Open **Pages → Home**. The preview beside the form is now your site. Add a **Text**, click it in the preview and type. Then publish the page and open `http://localhost:4000`.

Home starts with a **Hero**, which your site cannot show yet. Remove it, or add `hero` to the renderers. **Structure → Hero** lists its fields.

## 5. Make a component of your own

The code above already draws an `event`. Now SiteGore has to know it:

1. Under **Structure**, press **New component type** and call it `Event`. Its ID in the API becomes `event`, which the site's code uses.
2. Add four fields: **Title** (Text, required), **Starts** (Date), **Body** (Rich text) and **Picture** (Image). The names in the API become `title`, `starts`, `body` and `picture`. Save.
3. Under **Structure → Standard page**, tick **Event** among the components that the region `main` allows. Save.

Editors can now add an Event to a page. A field can also have a help text, a maximum length and a starting value.

Besides text and images, a field can be a link to a page, a repeating group, or shared content such as an author. `view.link`, `view.entries` and `view.items` read those, and [the example sites](../js/examples) use each of them. For a link typed as an address, check it with `isSafeUrl` from the kit before you put it in `href`.

You can also define component types in code and keep all structure in Git, so that a change to the site and to its components travel together. See [Keep structure in Git](structure-in-git.md).

## 6. Images

Editors upload images under **Media** or straight from a field, then crop them and choose the point that must stay visible. The kit's `Image` applies that, and takes its alternative text from the description of the file under **Media**. Give it `sizes`, as above, and browsers load a smaller version when that is enough.

A cropped image arrives as a `div` with `data-sg-crop` instead of an `img`, so style the two alike:

```css
.card :is(img, [data-sg-crop]) { width: 100%; aspect-ratio: 4 / 5; object-fit: cover; }
```

## 7. More than one language

Under **Connected site → Languages**, write one language per line with the main one first, such as `en English` and `da Dansk`. Open a page and choose **+ Dansk** above its form to make its Danish version, which gets its own address and is published by itself.

A page then comes with its `language` and with its other live versions in `translations`. The code above already sets `lang`. For a language switcher, add this to `Page.tsx` or `Page.astro`:

```jsx
{view.content.translations?.map((t) => <a href={t.slug} hreflang={t.language}>{t.language}</a>)}
```

React calls the attribute `hrefLang`, and wants a `key` on the link. Menus and lists must ask for one language, as in `cms.pages("da")` or `cms.query({ under: "/nyheder", language: "da" })`, or they show every language. Do that **before** the first translation is published.

## 8. Put it online

1. Under **Connected site**, make an API key for the live site, and delete the ones you do not use.
2. Give the site `SITEGORE_URL`, `SITEGORE_API_KEY` and, for Next.js, both of them during the build too.
3. Set **Your site's preview page** to the live site's `/preview`. A page served over `https` can only frame another `https` page, so the CMS and the site both need it.
4. Let your uptime monitoring open a page that SiteGore delivers, such as the start page, and warn you about any status but 200. That catches a stopped CMS and a refused key as well as a stopped site.

[Run SiteGore on a server](deployment.md) covers the CMS itself.

## When something does not work

| What you see | What to do |
| --- | --- |
| `send a valid API key as Authorization: Bearer <key>` | `SITEGORE_API_KEY` is missing or wrong. With several sites, use a key made in the right one. |
| `The CMS did not answer` | Open `SITEGORE_URL` followed by `/health` from where the site runs. In a container, `localhost` is the container itself. |
| Every page is “not found” | Nothing is published yet. Home starts as a draft. |
| The editor's preview stays empty | Open the preview address in a tab of its own to see the error. Check that **Your site's preview page** ends in `/preview`, and that the browser reaches it. |
| The browser says that it refused to frame the page | `SITEGORE_PUBLIC_URL` on the site is not the address you open the CMS at, counting `http` or `https` and the port. |
| The draft shows, but a click does not select anything | The preview page lacks `<Bridge>`, or draws components without the kit's `Component`. |

[The headless API](headless-api.md) has every request, for a site in another language or framework.
