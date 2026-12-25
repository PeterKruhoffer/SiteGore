// React components on top of sitegore.js. None uses state or effects, so all of them work as
// server components; the bridge is a plain script tag. Each takes `view`, from view() in
// sitegore.js, and puts the bridge's marks on what it renders only in previews.
import { createElement as h, Fragment } from "react";
import { bridgeUrl, cropBox } from "./sitegore.js";

/** Marks on an element. The bridge adds its classes there before React hydrates, which React would report in development. */
const marked = (attributes) => (Object.keys(attributes).length ? { ...attributes, suppressHydrationWarning: true } : attributes);

/** One component's root element, `div` unless `as` says otherwise. */
export function Component({ view, component, as = "div", ...props }) {
  return h(as, { ...props, ...marked(view.component(component)) });
}

/** The components in a region of the page, or of `parent`; `children` renders one of them. */
export function Region({ view, name, parent, as = "div", children, ...props }) {
  const { components, attributes } = view.region(name, parent);
  return h(as, { ...props, ...marked(attributes) }, components.map((c) => h(Fragment, { key: c.id }, children(c))));
}

/** A text or long-text field, `span` unless `as` says otherwise. Nothing while it is empty on a live page. */
export function Text({ view, source, field, as = "span", ...props }) {
  const { value, gap, attributes } = view.text(source, field);
  return value || gap ? h(as, { ...props, ...marked(attributes) }, value || gap) : null;
}

/** A rich-text field as safe HTML, `div` unless `as` says otherwise. */
export function RichText({ view, source, field, as = "div", ...props }) {
  const { html, gap, attributes } = view.richText(source, field);
  if (!html && !gap) return null;
  return html ? h(as, { ...props, ...marked(attributes), dangerouslySetInnerHTML: { __html: html } }) : h(as, { ...props, ...marked(attributes) }, h("p", null, gap));
}

/**
 * A picture field, as an `img` that takes the other props. With `sizes`, browsers load the smallest file
 * that is sharp enough. One an editor cropped comes as a `div` with `data-sg-crop` that takes the
 * `className`, `style`, `width` and `height` in place of the `img`; without a shape of its own, it has the crop's.
 */
export function Image({ view, source, field, className, style, id, width, height, ...props }) {
  const { src, alt, srcset, style: focus, crop, gap, attributes } = view.image(source, field);
  if (!src) return gap ? h("span", marked(attributes), gap) : null;
  const files = props.sizes && srcset ? { srcSet: srcset } : {};
  if (!crop) {
    const all = { ...focus, ...style };
    return h("img", { alt, id, className, width, height, ...files, ...props, ...(Object.keys(all).length && { style: all }), src, ...marked(attributes) });
  }
  const { box, shape, inside } = cropBox(crop.ratio, { width, height });
  return h("div", { "data-sg-crop": "", id, className, style: { ...box, ...style }, ...marked(attributes) },
    h("div", { style: shape }), h("div", { style: inside }, h("img", { alt, ...files, ...props, src, style: crop.style })));
}

/** A file field, as a link that shows the filename unless it has children. Other props go to the `a`. */
export function File({ view, source, field, children, ...props }) {
  const { href, filename, gap, attributes } = view.file(source, field);
  if (href) return h("a", { ...props, href, ...marked(attributes) }, children ?? filename);
  return gap ? h("span", marked(attributes), gap) : null;
}

/** The element that shows one shared item from view.items(), `div` unless `as` says otherwise. */
export function Item({ item, as = "div", ...props }) {
  return h(as, { ...props, ...marked(item.attributes) });
}

/** The CMS's bridge, for previews only. Put it last in `body`. */
export function Bridge({ view }) {
  return view.preview ? h("script", { src: bridgeUrl(view.publicUrl), defer: true }) : null;
}
