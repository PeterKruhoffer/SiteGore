/** JSON as the CMS sends it. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type Fields = { [name: string]: Json };

/** An icon a rich-text field offers. `src` is a site path, an http(s) address, or `/media/…` on the CMS. */
export interface RichIcon {
  id: string;
  label: string;
  src: string;
}
/** A field's definition, from a template, a component type or an item type. */
export interface Field {
  name: string;
  label: string;
  kind: string;
  required: boolean;
  options?: { value: string; label: string }[];
  /** The fields of each entry of a group field. */
  fields?: Field[];
  /** A rich-text field's settings. Without them it allows every format but tables, and offers no icons. */
  richtext?: { features: string[]; icons?: RichIcon[] };
}
export interface Region {
  name: string;
  allowed_component_types: string[];
  max_components: number;
}
export interface Component<F extends object = Fields> {
  id: string;
  type_id: string;
  /** The region of the page, or of `parent`, that it is in. */
  region: string;
  parent: string | null;
  fields: F;
}
export interface Media {
  id: string;
  filename: string;
  content_type: string;
  /** In bytes. */
  size: number;
  alt: string;
  /** An image's size in pixels. Left out when the CMS does not know it, or has not measured it yet. */
  width?: number;
  height?: number;
  /** The widths there are smaller files of, up to its own. Add `?w=960` to its address for one. */
  widths?: number[];
}
/**
 * How an editor framed the picture in one place, as fractions of its width and height. The field `image`
 * keeps the picture's ID, and `image.crop` beside it this. The focus point must stay in view.
 */
export interface Crop {
  media: string;
  x: number;
  y: number;
  width: number;
  height: number;
  focus_x: number;
  focus_y: number;
}
export interface PageLink {
  id: string;
  slug: string;
  title: string;
}
export interface SharedItem {
  id: string;
  type_id: string;
  name: string;
  fields: Fields;
  definitions: Field[];
  media: Media[];
  /** In a preview: this draft differs from what is live. */
  unpublished?: boolean;
}
export interface Page {
  id: string;
  title: string;
  slug: string;
  aliases: string[];
  template_id: string;
  components: Component[];
  seo: { title: string; description: string; image: string | null };
  fields: Fields;
}
/** Another live version of a page. */
export interface PageVersion {
  /** A language code, such as "da" or "en-GB". */
  language: string;
  id: string;
  slug: string;
  title: string;
}
export interface Content {
  page: Page;
  template: { id: string; name: string; regions: Region[]; fields: Field[] };
  component_types: { id: string; name: string; fields: Field[]; regions?: Region[] }[];
  media: Media[];
  links: PageLink[] | null;
  items: SharedItem[];
  /** The page's language. Left out in a site with one language. */
  language?: string;
  /** The page's other live versions, for `hreflang` links and a language switcher. */
  translations?: PageVersion[];
  /** Set by `client.preview()`: the marks for editing on the page are on. */
  preview?: true;
}
export interface PageSummary {
  id: string;
  title: string;
  slug: string;
  template_id: string;
  fields: Fields;
  /** Left out in a site with one language. */
  language?: string;
}
export interface Listing {
  pages: PageSummary[];
  total: number;
  offset: number;
  limit: number;
  media: Media[];
  links: PageLink[];
  items: SharedItem[];
}
export interface ItemListing {
  items: SharedItem[];
  total: number;
  offset: number;
  limit: number;
  related: SharedItem[];
  links: PageLink[];
}
export interface SearchAnswer {
  results: (PageSummary & { excerpt: string })[];
  total: number;
  offset: number;
  limit: number;
}

/** Why the CMS gave no content. `status` is 0 when nothing answered. */
export class CmsError extends Error {
  status: number;
  /** For a 404 at an alias or an earlier address: the page's path. Answer 301 to it. */
  redirect: string | null;
}
type Params = Record<string, string | number> | URLSearchParams;
export interface Client {
  content(slug: string, language?: string): Promise<Content>;
  preview(token: string): Promise<Content & { preview: true }>;
  pages(language?: string): Promise<PageSummary[]>;
  query(params: Params): Promise<Listing>;
  items(params: Params): Promise<ItemListing>;
  item(id: string): Promise<{ item: SharedItem; related: SharedItem[]; links: PageLink[] }>;
  search(words: string, offset?: number): Promise<SearchAnswer>;
}
/** A client for the headless API. Server side only: it holds the API key. */
export function createClient(options: { url: string; key: string }): Client;

export function richTextHtml(value: string | undefined, cmsUrl?: string, icons?: RichIcon[]): string;
export function isSafeUrl(url: string): boolean;
export function origin(url: string): string;
export function previewHeaders(publicUrl: string): Record<string, string>;
export function bridgeUrl(publicUrl: string): string;

/** Style properties, named as React names them. */
export type Style = Record<string, string>;
export function cssText(style: Style): string;
/** The styles of the elements around a cropped picture, the outermost first; see the kit's `Image`. */
export function cropBox(ratio: number, size?: { width?: number | string; height?: number | string }): { box: Style; shape: Style; inside: Style };

/** What fields are read from: a component, the page, a group entry or a shared item. */
export type Source = { fields: Fields; path?: string };
/** Attributes for the bridge; empty on live pages. */
export type Marks = Record<string, string>;
/** For an empty field in a preview, text such as "Title is empty" to show instead; otherwise "". */
type Gap = { gap: string; attributes: Marks };
export interface View {
  preview: boolean;
  publicUrl: string;
  content: Content;
  component(component: { id: string }): Marks;
  region(name: string, parent?: { id: string }): { components: Component[]; attributes: Marks };
  text(source: Source, field: string): Gap & { value: string };
  richText(source: Source, field: string): Gap & { html: string };
  image(source: Source, field: string): Gap & {
    src: string;
    alt: string;
    /** Its files by width, for `srcset` together with `sizes`; "" without smaller versions. */
    srcset: string;
    /** In pixels; 0 when unknown. */
    width: number;
    height: number;
    /** Keeps the editor's focus point in view where your CSS has `object-fit: cover`. */
    style: Style;
    /** Set when the editor cut something off: the style of the `img` inside the boxes of `cropBox`. */
    crop: { ratio: number; style: Style } | null;
  };
  file(source: Source, field: string): Gap & { href: string; filename: string; size: number };
  link(source: Source, field: string): PageLink | null;
  entries(source: Source, field: string): (Source & { path: string })[];
  items(source: Source, field: string): (SharedItem & { attributes: Marks })[];
}
/** How to show `content`. `publicUrl` is the CMS as browsers reach it, for media and the bridge. */
export function view(content: Content, options: { publicUrl: string }): View;
