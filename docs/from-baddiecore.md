# Bring a site over from BaddieCore

[Back to README](../README.md)

SiteGore can bring a whole BaddieCore site over: pages, components, templates, component types, shared content, images, PDFs, addresses, and what is live or scheduled. It reads BaddieCore's own API and changes nothing there.

## Do it

1. Open **Connected site → Export and import → Bring a site over**. With several sites, first open the one it should come to, or add one under **Sites**.
2. Enter BaddieCore's address and an administrator's username and password. If BaddieCore feeds a separate website, also enter its `BADDIE_CONTENT_API_KEY`, because only the API for websites says what is live.
3. SiteGore reads everything, then shows what comes over, what does not and what becomes different, page by page. Nothing has changed yet.
4. Choose **Bring it over**. Everything goes in at once, or nothing does. If this site has changed since the check in a way that matters, SiteGore stops and shows the new result instead.
5. Under **Connected site**, make an API key and set the preview page. Give the website the key and SiteGore's address in place of BaddieCore's. The website needs no other change, unless the check said that an ID becomes another.

SiteGore's server must be able to reach BaddieCore. It signs in with a password, so a BaddieCore that only has single sign-on cannot be read. The password is not stored, and SiteGore signs out when it has read the site. The address must start with https://, except on this machine or a private network, because the password would travel unencrypted.

## What does not come along

The check always lists losses under the page they are on. These never come:

- Members, groups, API keys, webhooks, connected agents and the preview address.
- Earlier versions of pages and shared content.
- A page's place in the review queue.
- A scheduled publication of an earlier version than the draft. BaddieCore does not hand that version out, so schedule the page again.
- The website, where BaddieCore shows the pages itself.

These come over changed:

- An ID with other characters than letters, numbers, hyphens and underscores gets a new one, everywhere it is named.
- A draft at an address where another page is still live gets `-2` after its address. BaddieCore allows that and SiteGore does not.

## Do it again

You can bring the same site over as often as you like, for example once to try it and once on the day you switch. What changed in BaddieCore comes along. What somebody changed in SiteGore since the last time stays as it is, and the check says so. A page that BaddieCore no longer has stays here until you delete it.

Pages that were here before and hold an address or an ID that BaddieCore's need are listed too. Tick **Move pages here that are in the way to the trash** to make room for BaddieCore's.

## Beside other sites

Pages, shared content and addresses on the other sites stay as they are. Sites share IDs and [structure](structure-in-git.md), so:

- A page or shared item whose ID another site uses gets the name of its site added, such as `home-blog`.
- A definition that another site uses is never replaced. If it holds everything BaddieCore's does, it is used as it is. Otherwise BaddieCore's comes beside it as `hero-blog`, and the website must know that name.
- A file that another site has already is not copied again. It is marked for every site.

## If it stops

A server that stops in the middle leaves the site as it was. Another one takes over after two minutes, and gives up after three tries.

Others cannot save while SiteGore checks or brings the site in, though the website keeps answering. With 4,000 short pages that was about 20 seconds each time. A save that waits for more than 15 seconds is refused and can be sent again. Memory follows the amount of text: 60 pages of 1 MB each took 470 MB. All drafts together may be 64 MB, and so may all live pages, without the files. A small site takes a second or two.
