import assert from "node:assert/strict";
import test from "node:test";
import { isSafeUrl, richTextHtml, view } from "./sitegore.js";

const doc = (...content) => JSON.stringify({ type: "doc", content });
const p = (...content) => ({ type: "paragraph", content });
const text = (t, ...marks) => ({ type: "text", text: t, marks });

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
