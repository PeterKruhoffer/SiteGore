# Several sites in one SiteGore

[Back to README](../README.md)

One SiteGore can run several websites. Each has its own pages, and all of them share the components, the members and, where you allow it, content and files. With one site, you see nothing of this.

## Add a site

**[Back up the database](back-up-and-upgrade.md) before the first time.** After this, versions of SiteGore from before 24 December 2026 can no longer run on that database.

1. Under **Connected site**, press **Add another site**. Give it a name, and choose the template for its start page. You are now in the new site, and the menu shows which one you are in and switches between them.
2. Still in the new site, make a key for its website under **Connected site → API keys**.
3. Set up the website, as in [Connect your own website](connect-a-website.md), with that key. It can be a copy of the first site's code, because the requests and answers are the same.
4. Set **Your site's preview page** to that website's `/preview`, still in the new site.
5. Open Home, write something and publish it.

**A key belongs to the site it was made in and reads only that site.** If the new website shows the first site's pages, it has the wrong key. The settings `SITEGORE_API_KEY` and `SITEGORE_PREVIEW_URL` are about the first site.

## What is separate, and what is shared

| | |
| --- | --- |
| Each site has its own | pages, addresses and old addresses, languages, preview page, API keys, webhooks, deleted pages |
| Every site shares | component types, templates, kinds of shared content, members, groups, structure keys |
| You choose | shared content and files belong to one site, until you tick **Every site may use it** |

The same address, such as `/about`, can be a page on each site. Pages do not move between sites, and publishing together offers only pages of the same site.

A template is offered on every site, unless you choose sites for it under **Structure**.

## Who works where

An editor gets paths on each site. A reviewer works on every site, or on those you tick. An administrator reaches all of them. Groups give both.

## Content on more than one site

Shared content that every site may use is edited on the site it belongs to. Publish it after you tick the box: until then the other sites can use it in drafts, but their visitors do not get it. Publishing it later updates every site that shows it and calls their webhooks.

An address in its text or link fields leads to the site it belongs to, with that site's full address. It stays available while another site uses it: taking that back is refused, with the names of the sites.

## For scripts and agents

`GET /api/export` and `POST /api/import` take `site=<id>`, and mean the first site without it. The ID is in the address of the site's pages, as in `/admin?site=blog`, and `main` is the first one.

An agent lists the sites with `get_site` and names one as `site` in the tools that take it. Without it, reading starts on the first site its member works on, and creating something is refused until it names one.
