import assert from "node:assert/strict";
import test from "node:test";
import { CmsError, createClient, cropBox, cssText, isSafeUrl, previewHeaders, richTextHtml, view } from "./sitegore.js";

const doc = (...content) => JSON.stringify({ type: "doc", content });
const p = (...content) => ({ type: "paragraph", content });
const text = (t, ...marks) => ({ type: "text", text: t, marks });

test("missing settings are named, and an error from a second copy of the kit is still a CmsError", async () => {
  await assert.rejects(createClient({ url: undefined, key: "k" }).content("/"), /Set SITEGORE_URL/);
  await assert.rejects(createClient({ url: "http://127.0.0.1:1", key: "" }).content("/"), /Set SITEGORE_API_KEY/);
  assert.throws(() => previewHeaders(undefined), /Set SITEGORE_URL/);
  assert.equal(previewHeaders("https://cms.example/admin")["Content-Security-Policy"], "frame-ancestors https://cms.example");
  const copy = await import("./sitegore.js?second");
  assert.ok(new copy.CmsError("gone", 404) instanceof CmsError);
  assert.ok(!(new TypeError("x") instanceof CmsError));
});

// The same cases as kit/richtext_tests.blood, so both kits write the same HTML.
test("rich text renders marks, lists and links as the Blood kit does, and escapes text", () => {
  const value = doc(
    { type: "heading", attrs: { level: 3 }, content: [text("A < B")] },
    { type: "bulletList", content: [{ type: "listItem", content: [p(text("one", { type: "bold" }, { type: "link", attrs: { href: "/media/x/a.pdf" } }))] }] },
  );
  assert.equal(richTextHtml(value, "https://cms.example"), '<h3>A &lt; B</h3><ul><li><p><strong><a href="https://cms.example/media/x/a.pdf">one</a></strong></p></li></ul>');
  assert.equal(richTextHtml("one\n\ntwo <b>"), "<p>one</p><p>two &lt;b&gt;</p>");
});

test("hostile links and HTML stay harmless", () => {
  for (const href of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\nscript:x", " javascript:x", "//evil.example", "data:text/html,<b>", "/\\evil.example", "vbscript:x"]) {
    assert.equal(richTextHtml(doc(p(text("x", { type: "link", attrs: { href } })))), "<p>x</p>", href);
  }
  assert.ok(isSafeUrl("/about#team") && isSafeUrl("mailto:a@b.c") && isSafeUrl("HTTPS://x.example"));
  const nasty = doc(
    p(text('"><img src=x onerror=alert(1)>', { type: "link", attrs: { href: '/a"onmouseover="alert(1)' } })),
    { type: "script", content: [text("alert(1)")] },
    { type: "image", attrs: { src: "javascript:alert(1)" } },
    { type: "paragraph", attrs: { onclick: "alert(1)" }, content: [text("'quoted'", { type: "bold", attrs: { class: "x" } })] },
  );
  assert.equal(richTextHtml(nasty), '<p><a href="/a&quot;onmouseover=&quot;alert(1)">&quot;&gt;&lt;img src=x onerror=alert(1)&gt;</a></p><p><strong>&#39;quoted&#39;</strong></p>');
  assert.equal(richTextHtml("{not json"), "");
  // Deep nesting stops instead of overflowing the stack.
  const open = '{"type":"blockquote","content":['.repeat(10_000);
  const deep = `{"type":"doc","content":[${open}${JSON.stringify(p(text("x")))}${"]}".repeat(10_000)}]}`;
  assert.ok(richTextHtml(deep).length < 1000);
});

// The same table as in kit/richtext_tests.blood.
test("a table scrolls in a box of its own, and its header cells say what they head", () => {
  const cell = (type, ...content) => ({ type, content: [p(...content)] });
  const row = (...content) => ({ type: "tableRow", content });
  const value = doc(
    { type: "table", content: [row(cell("tableHeader", text("A")), cell("tableHeader")), row(cell("tableHeader", text("B")), cell("tableCell", text("1 < 2"))), p()] },
    row(cell("tableCell", text("stray"))),
  );
  const box = '<div data-site-table="" tabindex="0" style="overflow-x:auto"><table><tbody>';
  assert.equal(richTextHtml(value), `${box}<tr><th scope="col"><p>A</p></th><th scope="col"><p></p></th></tr><tr><th scope="row"><p>B</p></th><td><p>1 &lt; 2</p></td></tr></tbody></table></div>`);
  assert.equal(richTextHtml(doc({ type: "table", content: [row(cell("tableHeader", text("B")), cell("tableCell"))] })),
    `${box}<tr><th scope="row"><p>B</p></th><td><p></p></td></tr></tbody></table></div>`);
  assert.equal(richTextHtml(doc({ type: "table", content: "x" }, { type: "table", content: [null, { type: "tableRow" }] })), `${box}</tbody></table></div>${box}<tr></tr></tbody></table></div>`);
});

const icon = (id, ...marks) => ({ type: "icon", attrs: { id }, marks });

test("icons come from the field's definition, wherever the field is", () => {
  const icons = [
    { id: "star", label: 'Star "gold"', src: "/icons/star.svg" }, { id: "drop", label: "Drop", src: "/media/m1/drop.png" },
    { id: "bad", label: "Bad", src: "javascript:alert(1)" }, { id: "tel", label: "Tel", src: "tel:112" },
  ];
  const style = 'style="display:inline;width:1em;height:1em;object-fit:contain;vertical-align:-.15em"';
  const value = doc(p(icon("star"), icon("drop", { type: "link", attrs: { href: "/x" } }), icon("bad"), icon("tel"), icon("gone")));
  assert.equal(richTextHtml(value, "https://cms.example", icons),
    `<p><img data-site-icon="star" src="/icons/star.svg" alt="Star &quot;gold&quot;" ${style}><a href="/x"><img data-site-icon="drop" src="https://cms.example/media/m1/drop.png" alt="Drop" ${style}></a></p>`);
  assert.equal(richTextHtml(value), "<p></p>");

  // The same ID is another picture in each definition, so a mix-up shows.
  const field = (src) => ({ name: "body", label: "Body", kind: "richtext", richtext: { icons: [{ id: "star", label: "Star", src }] } });
  const fields = { body: doc(p(icon("star"))) };
  const page = { id: "p", fields, components: [{ id: "a", type_id: "same", region: "main", parent: null, fields: { ...fields, rows: [fields], person: "i" } }] };
  const v = view({
    page, template: { fields: [field("/page.svg")] }, media: [], links: [],
    component_types: [{ id: "same", fields: [field("/component.svg"), { name: "rows", fields: [field("/row.svg")] }] }],
    items: [{ id: "i", type_id: "same", name: "I", fields, definitions: [field("/item.svg")], media: [] }],
  }, { publicUrl: "https://cms.example" });
  const [c] = page.components;
  for (const [source, src] of [[page, "/page.svg"], [c, "/component.svg"], [v.entries(c, "rows")[0], "/row.svg"], [v.items(c, "person")[0], "/item.svg"]]) {
    assert.match(v.richText(source, "body").html, new RegExp(`src="${src}"`));
  }
});

const content = (preview) => ({
  page: {
    id: "p", slug: "/", title: "Home", fields: { nav_title: "" },
    components: [
      { id: "a", type_id: "hero", region: "main", parent: null, fields: { title: "Hi", body: "", image: "m1", people: ["i1", "gone"] } },
      { id: "b", type_id: "stats", region: "panels", parent: "a", fields: { entries: [{ label: "" }] } },
    ],
  },
  template: { regions: [{ name: "main" }], fields: [{ name: "nav_title", label: "Menu title" }] },
  component_types: [
    { id: "hero", fields: [{ name: "body", label: "Body" }] },
    { id: "stats", fields: [{ name: "entries", fields: [{ name: "label", label: "Label" }] }] },
  ],
  media: [{ id: "m1", filename: "a b.png", content_type: "image/png", alt: "A drop" }],
  links: null,
  items: [{ id: "i1", name: 'Dr "Ottilie" Vane', fields: { role: "" }, media: [] }],
  ...(preview && { preview: true }),
});

test("marks and gaps appear only in previews", () => {
  for (const preview of [false, true]) {
    const v = view(content(preview), { publicUrl: "https://cms.example/" });
    const [hero] = v.region("main").components;
    const [stats] = v.region("panels", hero).components;
    const [entry] = v.entries(stats, "entries");
    const [item, ...rest] = v.items(hero, "people");
    assert.equal(rest.length, 0, "an item that is not live is left out");
    assert.equal(v.image(hero, "image").src, "https://cms.example/media/m1/a%20b.png");
    if (!preview) {
      for (const marks of [v.component(hero), v.region("main").attributes, v.text(hero, "title").attributes, item.attributes]) assert.deepEqual(marks, {});
      assert.equal(v.richText(hero, "body").gap, "");
      continue;
    }
    assert.deepEqual(v.component(hero), { "data-sg-component": "a" });
    assert.deepEqual(v.region("panels", hero).attributes, { "data-sg-region": "panels" });
    assert.deepEqual(v.text(hero, "title"), { value: "Hi", gap: "", attributes: { "data-sg-field": "title" } });
    assert.deepEqual(v.richText(hero, "body"), { html: "", gap: "Body is empty", attributes: { "data-sg-field": "body", "data-sg-empty": "" } });
    assert.deepEqual(v.text(entry, "label"), { value: "", gap: "Label is empty", attributes: { "data-sg-field": "entries/0/label", "data-sg-empty": "" } });
    assert.equal(v.text(v.content.page, "nav_title").gap, "Menu title is empty");
    assert.equal(v.file(hero, "brochure").gap, "", "a field the type does not define gets no gap");
    assert.deepEqual(item.attributes, { "data-sg-item": "i1", "data-sg-item-name": 'Dr "Ottilie" Vane' });
    // An item's own fields are changed in the item, so they carry no marks of the page's.
    assert.deepEqual(v.text(item, "role"), { value: "", gap: "", attributes: {} });
  }
});

// The same cases as kit/picture_tests.blood, so both kits show a picture the same way.
test("pictures come as the editor framed them, in the sizes there are", () => {
  const shown = (crop, media = {}) => {
    const data = content(false);
    data.media = [{ id: "m1", filename: "a b.jpg", content_type: "image/jpeg", alt: "A drop", width: 3000, height: 2000, widths: [480, 960], ...media }];
    data.page.components[0].fields["image.crop"] = crop;
    return view(data, { publicUrl: "https://cms.example" }).image(data.page.components[0], "image");
  };
  const file = "https://cms.example/media/m1/a%20b.jpg";
  const plain = shown(undefined);
  assert.deepEqual([plain.src, plain.style, plain.crop, plain.width, plain.height], [file, {}, null, 3000, 2000]);
  assert.equal(plain.srcset, `${file}?w=480 480w, ${file}?w=960 960w, ${file} 3000w`);
  // A picture with a smaller file of its full width never loads the original.
  const drawing = shown(undefined, { widths: [480, 3000] });
  assert.deepEqual([drawing.src, drawing.srcset], [`${file}?w=3000`, `${file}?w=480 480w, ${file}?w=3000 3000w`]);
  assert.equal(shown(undefined, { widths: undefined, width: undefined }).srcset, "", "a CMS or picture without sizes");
  assert.deepEqual(shown({ media: "m1", focus_x: 0.875, focus_y: 0.2 }).style, { objectPosition: "87.5% 20%" });

  const half = { media: "m1", x: 0.5, y: 0.25, width: 0.5, height: 0.5, focus_x: 0.875, focus_y: 0.5 };
  const cut = shown(half);
  assert.equal(cut.srcset, `${file}?w=480 240w, ${file}?w=960 480w, ${file} 1500w`);
  assert.equal(cut.crop.ratio, 1.5);
  assert.match(cssText(cut.crop.style), /left:calc\(75cqw - 0\.875 \* max\(200cqw, 300cqh\)\);top:calc\(50cqh - 0\.5 \* max\(133\.3333cqw, 200cqh\)\);width:max\(200cqw, 300cqh\);height:max\(133\.3333cqw, 200cqh\)/);
  assert.equal(cssText(cropBox(1.5).shape), "padding-top:66.6667%");
  assert.equal(cssText(cropBox(1.5, { width: "96", height: 96 }).shape), "padding-top:100%");

  // Without the picture's size, the focus point still holds.
  assert.deepEqual([shown(half, { width: undefined }).crop, shown(half, { width: undefined }).style], [null, { objectPosition: "87.5% 50%" }]);
  for (const wrong of [{ ...half, media: "m2" }, { ...half, width: "wide" }, "m1", null]) assert.deepEqual([shown(wrong).crop, shown(wrong).style], [null, {}]);
});
