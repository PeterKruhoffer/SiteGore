# Example sites

`astro` and `next-app` (App Router) show every page that SiteGore has published, and let editors change drafts on the page. Both draw all the components of a new SiteGore and of its demo shop, in `Blocks.astro` and `Blocks.jsx`.

With SiteGore [running on your machine](../../README.md#try-it) and Node 22 or newer:

```sh
cd js/examples/astro        # or js/examples/next-app
export SITEGORE_URL=http://localhost:3000 SITEGORE_API_KEY=local-development-api-key-change-me
npm ci && npm run build
PORT=4321 npm start
```

The site is at `http://localhost:4321`. It shows Home once you have published it.

To edit on this site instead of the demo shop, set **Connected site → Your site's preview page** in SiteGore to `http://localhost:4321/preview`.

[Connect your own website](../../docs/connect-a-website.md) builds such a site step by step. In a project of your own, install the kit as it says there, because `file:../../kit` works only here.
