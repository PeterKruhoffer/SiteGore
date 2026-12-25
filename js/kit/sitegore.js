// Connects a JavaScript site to SiteGore: reads content from the headless API, turns rich text
// into safe HTML, and gives the data-sg-* marks that let editors change a draft on the page.
// No dependencies, so it runs on servers, edge runtimes and in any framework. kit/client.blood,
// kit/richtext.blood and kit/preview.blood are the Blood versions of the same thing.
//
// The client handles the API key: use it on the server only.

/** Why the CMS gave no content. `redirect` is set when a missing path is an alias or an earlier address of a page. */
export class CmsError extends Error {
  constructor(message, status, redirect) {
    super(message);
    this.name = "CmsError";
    this.status = status;
    this.redirect = redirect ?? null;
  }
  // Astro's development server may load this file twice, and the copies' classes differ.
  static [Symbol.hasInstance](error) {
    return error instanceof Error && error.name === "CmsError";
  }
}

/** A client for `/api/headless`. `url` is where your server reaches the CMS. */
export function createClient({ url, key }) {
  const base = String(url).trim().replace(/\/+$/, "");
  const get = async (route) => {
    if (!url || !key) throw new CmsError(`createClient got no ${url ? "key. Set SITEGORE_API_KEY" : "url. Set SITEGORE_URL"} where the site runs`, 0);
    let response;
    try {
      // Nothing is cached, so a publish shows at once.
      response = await fetch(`${base}/api/headless/${route}`, {
        headers: { Authorization: `Bearer ${key}` },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      throw new CmsError(`The CMS did not answer: ${error.message}`, 0);
    }
    const body = await response.json().catch(() => null);
    if (response.ok && body) return body;
    throw new CmsError(body?.error || `The CMS answered ${response.status}`, response.status, body?.redirect);
  };
  const q = encodeURIComponent;
  return {
    /** The live page at `slug`, or its version in `language`, a code such as "da". A 404 may carry `redirect`, for an alias or an earlier address: answer 301 to it. */
    content: (slug, language) => get(`content?slug=${q(slug)}${language ? `&language=${q(language)}` : ""}`),
    /** The draft a preview token names. Required fields may still be empty. */
    preview: async (token) => ({ ...(await get(`preview?token=${q(token)}`)), preview: true }),
    /** Every live page, or those in `language`, without components, for menus, breadcrumbs and sitemaps. */
    pages: (language) => get(language ? `pages?language=${q(language)}` : "pages"),
    /** Live pages filtered, sorted and paged, as `{under: "/journal", sort: "-field.date", limit: 6}`. */
    query: (params) => get(`query?${new URLSearchParams(params)}`),
    /** Live shared items, with the parameters of `query` but `type` for the item type. */
    items: (params) => get(`items?${new URLSearchParams(params)}`),
    item: (id) => get(`items/${q(id)}`),
    /** Live pages that match the words in `q`, best first. */
    search: (words, offset = 0) => get(`search?q=${q(words)}&offset=${offset}`),
  };
}

// ---- Rich text ----

const escape = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** An address safe to load a picture from: a site path or an http(s) address. */
const isSafeSrc = (url) => isSafeUrl(url) && /^(\/|https?:)/i.test(url);

/** A link target safe to put in `href`: a site path, an anchor, or an http(s), mail or phone address. */
export function isSafeUrl(url) {
  if (typeof url !== "string" || /[\x00-\x20\x7f\\]/.test(url)) return false;
  if (url.startsWith("/")) return !url.startsWith("//");
  return url.startsWith("#") || /^(https?:\/\/|mailto:|tel:)/i.test(url);
}

const BLOCKS = { paragraph: "p", bulletList: "ul", orderedList: "ol", listItem: "li", blockquote: "blockquote" };
const MARKS = { bold: "strong", italic: "em", underline: "u", strike: "s" };
const MAX_DEPTH = 20;
/** How an icon sits in a line, whatever the site's own styles say about pictures. */
const ICON_STYLE = "display:inline;width:1em;height:1em;object-fit:contain;vertical-align:-.15em";
/** A table wider than its column scrolls by itself, so that a phone never scrolls the whole page
 *  sideways. The tab stop lets a keyboard scroll it in browsers that give it none. */
const TABLE_BOX = '<div data-site-table="" tabindex="0" style="overflow-x:auto">';

/**
 * A rich-text value as HTML, with all text escaped and unsafe links dropped. Links to the media
 * library get `cmsUrl` in front, as do icons from it. `icons` are the field's, from
 * `richtext.icons` in its definition; an icon not among them is left out. A value that is not a
 * rich-text document shows as paragraphs.
 */
export function richTextHtml(value, cmsUrl = "", icons = []) {
  if (typeof value !== "string" || !value) return "";
  if (!value.startsWith("{")) {
    return value.split(/\r?\n/).filter((line) => line.trim()).map((line) => `<p>${escape(line)}</p>`).join("");
  }
  let doc = null;
  try { doc = JSON.parse(value); } catch {}
  const children = (node, depth) =>
    depth > MAX_DEPTH || !Array.isArray(node?.content) ? "" : node.content.map((child) => html(child, depth + 1)).join("");
  const fromCms = (url) => escape(url.startsWith("/media/") ? cmsUrl + url : url);
  const list = (node) => (Array.isArray(node?.content) ? node.content : []);
  // A header cell says what it heads, for screen readers: its column in a first row of only header
  // cells, its row anywhere else.
  const table = (node, depth) => {
    const rows = list(node).map((row, r) => {
      if (row?.type !== "tableRow") return "";
      const scope = r === 0 && list(row).every((cell) => cell?.type === "tableHeader") ? "col" : "row";
      return `<tr>${list(row).map((cell) => (cell?.type === "tableHeader" ? `<th scope="${scope}">${children(cell, depth + 2)}</th>`
        : cell?.type === "tableCell" ? `<td>${children(cell, depth + 2)}</td>` : "")).join("")}</tr>`;
    });
    return `${TABLE_BOX}<table><tbody>${rows.join("")}</tbody></table></div>`;
  };
  const html = (node, depth) => {
    if (node?.type === "text" || node?.type === "icon") {
      const icon = node.type === "icon" && icons.find(({ id, src }) => id === node.attrs?.id && isSafeSrc(src));
      if (node.type === "icon" && !icon) return "";
      let open = "", close = "";
      for (const mark of Array.isArray(node.marks) ? node.marks : []) {
        const href = mark?.attrs?.href;
        const tag = mark?.type === "link" ? isSafeUrl(href) && "a" : Object.hasOwn(MARKS, mark?.type) && MARKS[mark.type];
        if (!tag) continue;
        open += tag === "a" ? `<a href="${fromCms(href)}">` : `<${tag}>`;
        close = `</${tag}>` + close;
      }
      const inner = icon
        ? `<img data-site-icon="${escape(icon.id)}" src="${fromCms(icon.src)}" alt="${escape(icon.label ?? "")}" style="${ICON_STYLE}">`
        : escape(typeof node.text === "string" ? node.text : "");
      return open + inner + close;
    }
    if (node?.type === "hardBreak") return "<br>";
    if (node?.type === "table") return table(node, depth);
    const tag = node?.type === "heading" ? (node.attrs?.level === 3 ? "h3" : "h2") : Object.hasOwn(BLOCKS, node?.type) && BLOCKS[node.type];
    return tag ? `<${tag}>${children(node, depth)}</${tag}>` : "";
  };
  return children(doc, 0);
}

// ---- Previews ----

/** The scheme, host and port of `url`. */
export const origin = (url) => new URL(url).origin;

/** Headers for a preview answer: only the CMS may frame it, and nobody may keep it. */
export const previewHeaders = (publicUrl) => {
  if (!URL.canParse(publicUrl)) throw new Error(`previewHeaders needs the CMS's full address, not "${publicUrl ?? ""}". Set SITEGORE_URL, or SITEGORE_PUBLIC_URL, also where the site is built`);
  return {
    "Content-Security-Policy": `frame-ancestors ${origin(publicUrl)}`,
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
  };
};

/** The CMS's bridge script, which previews load. `publicUrl` is the CMS as browsers reach it. */
export const bridgeUrl = (publicUrl) => `${String(publicUrl).replace(/\/+$/, "")}/assets/bridge.js`;

// ---- Pictures ----

/** `n` to four decimals, as CSS and the Blood kit write it. */
const four = (n) => String(Math.round(n * 1e4) / 1e4);

/** How an editor framed the picture in `field`: `{field}.crop` beside it, if it is for that picture. */
const cropOf = (source, field) => {
  const crop = source?.fields?.[`${field}.crop`];
  if (!crop || crop.media !== source.fields[field]) return null;
  const { x = 0, y = 0, width = 1, height = 1 } = crop;
  const { focus_x = x + width / 2, focus_y = y + height / 2 } = crop;
  return [x, y, width, height, focus_x, focus_y].every(Number.isFinite) && width > 0 && height > 0 ? { x, y, width, height, focus_x, focus_y } : null;
};

/**
 * Places the whole picture so that the crop fills the box around it, whatever shape that has, and what
 * does not fit is cut evenly around the focus point, as `object-position` does it. `cqw` and `cqh` are
 * hundredths of the box's width and height.
 */
const cropStyle = (shape, { x, y, width: w, height: h, focus_x, focus_y }) => {
  const width = `max(${four(100 / w)}cqw, ${four((100 * shape) / h)}cqh)`;
  const height = `max(${four(100 / (w * shape))}cqw, ${four(100 / h)}cqh)`;
  return {
    display: "block", position: "absolute",
    left: `calc(${four(((focus_x - x) / w) * 100)}cqw - ${four(focus_x)} * ${width})`,
    top: `calc(${four(((focus_y - y) / h) * 100)}cqh - ${four(focus_y)} * ${height})`,
    width, height, maxWidth: "none", maxHeight: "none", margin: "0", padding: "0", border: "0", borderRadius: "0", boxShadow: "none", objectFit: "fill",
  };
};

/** The styles of the elements around a cropped picture: the box itself, one that gives it the crop's shape when it has none, and one to measure it. */
export const cropBox = (ratio, { width, height } = {}) => {
  const px = Number.parseFloat(width) > 0 ? Number.parseFloat(width) : 0;
  const shape = px && Number.parseFloat(height) > 0 ? Number.parseFloat(height) / px : 1 / ratio;
  return {
    box: { ...(px && { width: `${px}px`, maxWidth: "100%" }), overflow: "hidden", contain: "paint" },
    shape: { paddingTop: `${four(shape * 100)}%` },
    inside: { position: "absolute", inset: "0", containerType: "size" },
  };
};

/** A style object, as React takes it, as the text of a `style` attribute. */
export const cssText = (style) =>
  Object.entries(style).map(([name, value]) => `${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${value}`).join(";");

const string = (source, field) => (typeof source?.fields?.[field] === "string" ? source.fields[field] : "");

/**
 * What a page needs to show `content`: its fields, media, links and shared items, with the marks
 * for the CMS's bridge when `content` is a preview. `publicUrl` is the CMS as browsers reach it.
 */
export function view(content, { publicUrl }) {
  const on = content.preview === true;
  const cms = String(publicUrl).replace(/\/+$/, "");
  const marked = new WeakSet([content.page, ...content.page.components]);
  const items = content.items ?? [];
  const media = [...(content.media ?? []), ...items.flatMap((item) => item.media ?? [])];
  const mark = (attributes) => (on ? attributes : {});
  const name = (source, field) => (source.path ?? "") + field;

  /** The field's definition, or undefined. A shared item carries its own. */
  const definition = (source, field) => {
    const owner = source.of ?? source;
    const defs = owner === content.page
      ? content.template.fields
      : owner.definitions ?? content.component_types.find((type) => type.id === owner.type_id)?.fields;
    const group = source.of && defs?.find((def) => def.name === source.path.split("/")[0])?.fields;
    return (group ?? defs ?? []).find((def) => def.name === field);
  };
  // An empty field shows editors a gap with the field's label, which typing replaces. A field its
  // type does not define has no label and no gap.
  const label = (source, field) => {
    const def = definition(source, field);
    return def ? def.label || def.name : "";
  };
  // Fields of shared items carry no marks: the item's own mark tells editors where to change them.
  const marks = (source) => on && marked.has(source.of ?? source);
  const fieldMarks = (source, field, empty) =>
    marks(source) ? { "data-sg-field": name(source, field), ...(empty && { "data-sg-empty": "" }) } : {};
  const gap = (source, field, empty) => (empty && marks(source) && label(source, field) ? `${label(source, field)} is empty` : "");
  const file = (source, field) => media.find((m) => m.id === string(source, field));
  const url = (m) => `${cms}/media/${m.id}${m.filename ? `/${encodeURIComponent(m.filename)}` : ""}`;
  const isPdf = (m) => m?.content_type === "application/pdf";

  return {
    preview: on,
    publicUrl: cms,
    content,
    /** Attributes for a component's root element. */
    component: (component) => mark({ "data-sg-component": component.id }),
    /**
     * The components in a region of the page, or of `parent`, in order. Put `attributes` on the
     * element that holds them, so editors can drag a component into it while it is empty.
     */
    region: (region, parent) => ({
      components: content.page.components.filter((c) => c.region === region && (c.parent ?? null) === (parent?.id ?? null)),
      attributes: mark({ "data-sg-region": region }),
    }),
    // Each field below comes with `attributes` for the element that shows it, and `gap`: for an
    // empty field in a preview, text such as "Title is empty" to show instead, which editors click
    // to fill in. Elsewhere `gap` is "", and an empty field shows nothing.

    /** A text or long-text field. */
    text(source, field) {
      const value = string(source, field);
      return { value, gap: gap(source, field, !value), attributes: fieldMarks(source, field, !value) };
    },
    /** A rich-text field as safe HTML, with the icons the field offers. */
    richText(source, field) {
      const html = richTextHtml(string(source, field), cms, definition(source, field)?.richtext?.icons);
      const empty = !/<br>|<img |<table>|[^\s<>](?![^<]*>)/.test(html);
      return { html: empty ? "" : html, gap: gap(source, field, empty), attributes: fieldMarks(source, field, empty) };
    },
    /**
     * A picture field, with its alt text from the media library and as the editor framed it.
     * `srcset` names its smaller versions; use it together with `sizes`. `style` keeps the editor's
     * focus point in view where your CSS has `object-fit: cover`. `crop` is null unless the editor cut
     * something off: then show the `img` with `crop.style` inside the boxes of `cropBox(crop.ratio)`,
     * as the kit's `Image` components do. `width` and `height` are the file's own, 0 when unknown.
     */
    image(source, field) {
      const m = file(source, field);
      const shown = !!m && !isPdf(m);
      const crop = shown ? cropOf(source, field) : null;
      const { width = 0, height = 0, widths = [] } = shown ? m : {};
      const cuts = !!crop && width > 0 && height > 0 && (crop.width < 1 || crop.height < 1);
      // A browser that needs 500 pixels for half a picture needs a file 1000 wide.
      const wide = (w) => `${Math.max(1, Math.round(w * (crop?.width ?? 1)))}w`;
      // The whole picture may have a smaller file too, as WebP or JPEG in place of a PNG.
      const whole = widths.includes(width);
      return {
        src: shown ? url(m) + (whole ? `?w=${width}` : "") : "", alt: shown ? m.alt ?? "" : "",
        srcset: widths.length ? [...widths.map((w) => `${url(m)}?w=${w} ${wide(w)}`), ...(whole ? [] : [`${url(m)} ${wide(width)}`])].join(", ") : "",
        width, height,
        style: crop && !cuts ? { objectPosition: `${four(crop.focus_x * 100)}% ${four(crop.focus_y * 100)}%` } : {},
        crop: cuts ? { ratio: (width * crop.width) / (height * crop.height), style: cropStyle(width / height, crop) } : null,
        gap: gap(source, field, !shown), attributes: fieldMarks(source, field, !shown),
      };
    },
    /** A file field, such as a PDF. `size` is in bytes. */
    file(source, field) {
      const m = file(source, field);
      return { href: m ? url(m) : "", filename: m?.filename ?? "", size: m?.size ?? 0, gap: gap(source, field, !m), attributes: fieldMarks(source, field, !m) };
    },
    /** A page field: the live page it names, or null. */
    link: (source, field) => (content.links ?? []).find((link) => link.id === string(source, field)) ?? null,
    /** The entries of a group field. Read each with the functions above, as you would a component. */
    entries: (source, field) =>
      (Array.isArray(source.fields?.[field]) ? source.fields[field] : []).map((fields, index) => ({
        fields, path: `${name(source, field)}/${index}/`, of: source.of ?? source,
      })),
    /**
     * The live shared items an item or items field names, in order. Read their fields as a
     * component's; `attributes` go on the element that shows the item, which tells editors it is shared.
     */
    items: (source, field) =>
      [source.fields?.[field]].flat().flatMap((id) => {
        const item = items.find((item) => item.id === id);
        return item ? [{ ...item, attributes: mark({ "data-sg-item": item.id, "data-sg-item-name": item.name }) }] : [];
      }),
  };
}
