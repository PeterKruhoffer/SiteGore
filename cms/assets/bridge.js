// Runs inside a site's preview page, framed by the CMS's page editor. Editors type into text on
// the page, use a small toolbar on the selected component, and the CMS keeps its form in step:
// it saves, checks and undoes as it does for the form. The bridge itself never saves.
//
// The site marks each component's root element with data-sg-component="<id>" (components inside
// components work the same) and each element that shows one field with data-sg-field="<name>",
// or "<group>/<index>/<field>" inside a group. An element marked data-sg-empty shows a gap for
// an empty field; typing replaces it. Only fields the CMS names as text, long text or rich text
// are typed in place; a picture the CMS names as media offers its picker, and the rest open in
// the form. An element marked data-sg-item="<id>" (and data-sg-item-name) shows a shared item:
// it says so and offers to open the item.
//
// Messages are {sitegore: true, type, …}, and go only to and from the CMS this script came from:
//   to the CMS    ready | scrolled {y} | select {component, field, inPage} | editing {on}
//                 edit {component, field, value} | paste {html, text, component, field} | act {action, component}
//                 act {action: "media", component, field} | act {action: "item", item}
//   from the CMS  model {fields, parts, formats} | highlight {component, scroll} | scroll {y} | insert {html}
(() => {
  const cms = new URL(document.currentScript.src).origin;
  if (window.parent === window) return;
  const send = (message) => window.parent.postMessage({ sitegore: true, ...message }, cms);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const safe = (href) => /^(https?:\/\/|mailto:|tel:|#|\/(?!\/))\S*$/i.test(href);

  /** "<component> <field>" → "text" | "textarea" | "rich" | "media"; and per component {name, up, down, parent, add}. */
  let fields = {};
  let parts = {};
  /** "<component> <field>" → the formats a rich-text field allows, space-separated. */
  let formats = {};
  let active = "";
  /** The text being typed: {element, id, field, kind}. */
  let editing = null;

  const style = document.createElement("style");
  style.textContent = `
    [data-sg-component] { cursor: pointer; }
    [data-sg-component]:hover:not(:has([data-sg-component]:hover)) { outline: 2px solid #c8102e66; outline-offset: -2px; }
    [data-sg-component].sg-active { outline: 2px solid #c8102e; outline-offset: -2px; }
    .sg-typing [data-sg-field].sg-text { cursor: text; }
    .sg-typing [data-sg-field].sg-text:hover { background: #c8102e14; }
    [data-sg-field][contenteditable] { outline: 2px dashed #c8102e; outline-offset: 4px; cursor: text; }
    [data-sg-field][contenteditable]:empty { display: inline-block; min-width: 3em; }`;
  document.head.append(style);
  document.documentElement.classList.add("sg-typing");

  // The tools live in a shadow root, so the site's styles and theirs never meet.
  const host = document.createElement("sitegore-tools");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>
    .bar { position: fixed; z-index: 2147483647; display: flex; flex-wrap: wrap; max-width: calc(100vw - 8px);
      background: #1c1e21; color: #fff; font: 600 12px/1 system-ui, sans-serif; border-radius: 6px; box-shadow: 0 6px 20px #0005; overflow: hidden; }
    .bar[hidden] { display: none; }
    b { padding: 0 10px; line-height: 34px; max-width: 12em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #c9ced6; }
    button { all: unset; box-sizing: border-box; min-width: 34px; height: 34px; padding: 0 10px; text-align: center; cursor: pointer; white-space: nowrap; }
    button:hover, button[aria-pressed="true"] { background: #a8122a; }
    button:focus-visible { outline: 2px solid #90baf3; outline-offset: -2px; }
    button:disabled { opacity: .35; pointer-events: none; }
    input { width: 220px; height: 26px; margin: 4px; border: 0; border-radius: 4px; padding: 0 8px; font: 13px system-ui, sans-serif; }
    input[aria-invalid="true"] { outline: 2px solid #ff9a62; }
  </style><div class="bar" role="toolbar" aria-label="Component" hidden></div><div class="bar" role="toolbar" aria-label="Text" hidden></div>
    <div class="bar" role="toolbar" aria-label="Picture or shared item" hidden></div>`;
  const [componentBar, textBar, offerBar] = $$(".bar", shadow);
  document.body.append(host);

  const componentOf = (element) => element?.closest("[data-sg-component]");
  const idOf = (element) => componentOf(element)?.dataset.sgComponent ?? "";
  const find = (id) => $$("[data-sg-component]").find((e) => e.dataset.sgComponent === id && e.checkVisibility()) ?? document.querySelector(`[data-sg-component="${CSS.escape(id)}"]`);
  const kindOf = (element) => fields[`${idOf(element)} ${element.dataset.sgField}`];
  const typed = (element) => ["text", "textarea", "rich"].includes(kindOf(element));

  const button = (label, text, press) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.title = label;
    b.setAttribute("aria-label", label);
    b.addEventListener("mousedown", (event) => event.preventDefault()); // keeps the caret in the text
    b.addEventListener("click", press);
    return b;
  };

  // ---- The selected component and its tools ----

  const showComponentBar = () => {
    const part = parts[active];
    // While text is typed, the text's own tools are enough; the component's would cover the words.
    componentBar.hidden = !part || !!editing;
    if (componentBar.hidden) return;
    const act = (action) => () => { stopText(); send({ type: "act", action, component: active }); };
    const name = document.createElement("b");
    name.textContent = part.name;
    const up = button(`Move ${part.name} up`, "↑", act("up"));
    const down = button(`Move ${part.name} down`, "↓", act("down"));
    const add = button(`Add a component below ${part.name}`, "+ Add", act("add"));
    up.disabled = !part.up;
    down.disabled = !part.down;
    add.disabled = !part.add;
    const outer = parts[part.parent];
    componentBar.replaceChildren(
      ...(outer ? [button(`Select ${outer.name}, which this is in`, `‹ ${outer.name}`, () => { stopText(); activate(part.parent); send({ type: "select", component: part.parent }); })] : []),
      name, up, down, add, button(`Duplicate ${part.name}`, "Duplicate", act("copy")),
      button(`Hide ${part.name} on the site`, "Hide", act("hide")), button(`Remove ${part.name}`, "Remove", act("remove")));
    place();
  };

  const activate = (id, scroll) => {
    for (const element of $$(".sg-active")) element.classList.remove("sg-active");
    active = id ?? "";
    const element = active && find(active);
    if (element) {
      element.classList.add("sg-active");
      // A component in closed details, or an accordion panel itself, is opened to be seen.
      for (let up = element; up; up = up.parentElement) if (up.tagName === "DETAILS") up.open = true;
      if (scroll) element.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    showComponentBar();
  };

  // ---- A picture or a shared item, clicked ----

  /** The element the offer bar sits on. */
  let offered = null;

  const offer = (target) => {
    const item = target?.closest("[data-sg-item]");
    const picture = !item && target?.closest("[data-sg-field]");
    offered = item ?? (picture && kindOf(picture) === "media" ? picture : null);
    offerBar.hidden = !offered || !!editing;
    if (offerBar.hidden) return;
    const name = document.createElement("b");
    name.style.maxWidth = "22em";
    if (item) {
      name.textContent = `Shared · ${item.dataset.sgItemName}`;
      name.title = "Shared content: a change shows on every page that uses it.";
      offerBar.replaceChildren(name, button(`Open ${item.dataset.sgItemName} in a new tab`, "Open item ↗", () => send({ type: "act", action: "item", item: item.dataset.sgItem })));
    } else {
      name.textContent = "Picture";
      offerBar.replaceChildren(name, button("Choose another picture", "Change picture", () => send({ type: "act", action: "media", component: idOf(picture), field: picture.dataset.sgField })));
    }
    place();
  };

  /** Keeps the toolbars at their component and text while the page scrolls or grows. */
  const place = () => {
    const at = (bar, element, right, inside) => {
      if (bar.hidden || !element) return;
      const box = element.getBoundingClientRect();
      const x = right ? box.right - bar.offsetWidth : box.left + (inside ? 8 : 0);
      // Inside a large element, such as a picture; above a small one, such as a byline.
      const above = inside && box.height > 3 * bar.offsetHeight ? -1 : box.top - bar.offsetHeight - 6;
      bar.style.left = `${Math.max(4, Math.min(x, innerWidth - bar.offsetWidth - 4))}px`;
      bar.style.top = `${above >= 4 ? above : Math.min(Math.max(4, box.top + 4), innerHeight - bar.offsetHeight - 4)}px`;
    };
    at(componentBar, active && find(active), true);
    at(textBar, editing?.element, false);
    at(offerBar, offered, false, true);
  };

  // ---- Typing ----

  const read = ({ element, kind }) => {
    if (kind === "rich") return element.innerHTML;
    const copy = element.cloneNode(true);
    for (const br of copy.querySelectorAll("br")) br.replaceWith("\n");
    const text = copy.textContent.replace(/\n$/, "");
    return kind === "text" ? text.replace(/\s*\n\s*/g, " ") : text;
  };

  const showTextBar = () => {
    textBar.hidden = editing?.kind !== "rich";
    if (textBar.hidden) return;
    const command = (name, value) => () => document.execCommand(name, false, value);
    const tools = [["bold", "B", "Bold"], ["italic", "I", "Italic"], ["underline", "U", "Underline"],
      ["insertUnorderedList", "•", "Bulleted list"], ["insertOrderedList", "1.", "Numbered list"]].map(([name, text, label]) => {
      const tool = button(label, text, () => { command(name)(); showTextBar(); });
      tool.setAttribute("aria-pressed", String(document.queryCommandState(name)));
      return tool;
    });
    tools.push(button("Heading", "H", () => { document.execCommand("formatBlock", false, document.queryCommandValue("formatBlock") === "h2" ? "p" : "h2"); showTextBar(); }));
    tools.push(button("Link", "Link", showLinkInput));
    const allowed = formats[`${editing.id} ${editing.field}`]?.split(" ");
    const NEEDS = { Bold: "bold", Italic: "italic", Underline: "underline", "Bulleted list": "bullet_list", "Numbered list": "ordered_list", Heading: "heading", Link: "link" };
    textBar.replaceChildren(...tools.filter((t) => !allowed || allowed.includes(NEEDS[t.title])));
    place();
  };

  const showLinkInput = () => {
    const range = getSelection().rangeCount ? getSelection().getRangeAt(0) : null;
    const current = range?.startContainer.parentElement?.closest("a");
    const input = document.createElement("input");
    input.setAttribute("aria-label", "Link address");
    input.placeholder = "/page or https://…";
    input.value = current?.getAttribute("href") ?? "";
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault();
      const href = input.value.trim();
      if (event.key === "Enter" && href && !safe(href)) return input.setAttribute("aria-invalid", "true");
      editing?.element.focus();
      if (range) { getSelection().removeAllRanges(); getSelection().addRange(range); }
      if (event.key === "Enter") document.execCommand(href ? "createLink" : "unlink", false, href);
      showTextBar();
    });
    textBar.replaceChildren(input);
    input.focus();
  };

  const startText = (element, kind) => {
    stopText();
    const id = idOf(element);
    if (element.hasAttribute("data-sg-empty")) {
      element.replaceChildren();
      element.removeAttribute("data-sg-empty");
      element.classList.remove("gap");
      // The emptied gap shrinks, so the press may now land beside it; it takes the caret anyway.
      setTimeout(() => {
        if (editing?.element !== element || element.contains(getSelection().anchorNode)) return;
        element.focus();
        getSelection().collapse(element, 0);
      });
    }
    element.contentEditable = kind === "rich" ? "true" : "plaintext-only";
    const typing = { element, id, field: element.dataset.sgField, kind };
    typing.onInput = () => send({ type: "edit", component: id, field: typing.field, value: read(typing) });
    element.addEventListener("input", typing.onInput);
    editing = typing;
    offer(null);
    if (active !== id) activate(id);
    else showComponentBar();
    send({ type: "editing", on: true });
    send({ type: "select", component: id, field: typing.field, inPage: true });
    showTextBar();
  };

  const stopText = () => {
    if (!editing) return;
    const { element, onInput } = editing;
    editing = null;
    element.removeEventListener("input", onInput);
    element.removeAttribute("contenteditable");
    showTextBar();
    showComponentBar();
    send({ type: "editing", on: false });
  };

  // ---- The editor's pointer and keys ----

  // Typing starts before the browser places the caret, so the caret lands where the editor pressed.
  document.addEventListener("pointerdown", (event) => {
    if (event.composedPath().includes(host) || editing?.element.contains(event.target)) return;
    const field = event.button === 0 && event.target.closest?.("[data-sg-field]");
    if (field && typed(field)) startText(field, kindOf(field));
    else stopText();
  }, true);

  document.addEventListener("click", (event) => {
    if (event.composedPath().includes(host)) return;
    const inText = editing?.element.contains(event.target);
    // A summary still opens and closes its details, unless the editor is typing in it.
    if (inText || !event.target.closest("summary")) event.preventDefault();
    if (inText) return;
    offer(event.target);
    const component = componentOf(event.target);
    const pageField = !component && event.target.closest("[data-sg-field]");
    // With a picture's or an item's offer on the page, the form keeps out of the way, as for typing.
    const inPage = !!offered;
    if (pageField) send({ type: "select", component: "", field: pageField.dataset.sgField, inPage });
    if (!component) return;
    activate(component.dataset.sgComponent);
    const field = event.target.closest("[data-sg-field]");
    const own = field && componentOf(field) === component ? field.dataset.sgField : "";
    send({ type: "select", component: component.dataset.sgComponent, field: own, inPage });
  }, true);

  document.addEventListener("keydown", (event) => {
    if (event.composedPath().includes(host)) return;
    if (editing) {
      // Space in a summary would open or close its details instead of typing.
      if (event.key === " " && editing.element.closest("summary")) { event.preventDefault(); document.execCommand("insertText", false, " "); }
      if (event.key === "Escape" || (event.key === "Enter" && editing.kind === "text")) {
        event.preventDefault();
        const { element } = editing;
        stopText();
        element.blur();
      }
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      send({ type: "act", action: "undo" });
    }
  }, true);

  // Shortcuts such as Ctrl+U do nothing where the field does not allow the format.
  document.addEventListener("beforeinput", (event) => {
    const format = { formatBold: "bold", formatItalic: "italic", formatUnderline: "underline" }[event.inputType];
    const allowed = editing && formats[`${editing.id} ${editing.field}`]?.split(" ");
    if (format && allowed && !allowed.includes(format)) event.preventDefault();
  }, true);

  // A field takes only what it allows: plain text, or rich text the CMS has cleaned.
  document.addEventListener("paste", (event) => {
    if (!editing) return;
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    if (editing.kind !== "rich") return document.execCommand("insertText", false, editing.kind === "text" ? text.replace(/\s*\n\s*/g, " ") : text);
    send({ type: "paste", html: event.clipboardData.getData("text/html"), text, component: editing.id, field: editing.field });
  }, true);
  document.addEventListener("drop", (event) => { if (editing) event.preventDefault(); }, true);
  document.addEventListener("selectionchange", () => { if (editing?.kind === "rich" && !shadow.activeElement) showTextBar(); });

  window.addEventListener("message", (event) => {
    if (event.origin !== cms || event.source !== window.parent || !event.data?.sitegore) return;
    const { data } = event;
    if (data.type === "model") {
      ({ fields, parts, formats = {} } = data);
      for (const element of $$("[data-sg-field]")) element.classList.toggle("sg-text", typed(element));
      showComponentBar();
    }
    // The editor's own click already selected it; scrolling now would move the page under them.
    if (data.type === "highlight" && data.component !== active) activate(data.component, data.scroll);
    if (data.type === "highlight" && !data.component) activate("");
    if (data.type === "scroll") window.scrollTo(0, data.y);
    if (data.type === "insert" && editing) document.execCommand("insertHTML", false, data.html);
  });
  addEventListener("resize", place);
  addEventListener("scroll", () => { place(); send({ type: "scrolled", y: scrollY }); }, { passive: true });
  new ResizeObserver(place).observe(document.body);
  send({ type: "ready" });
})();
