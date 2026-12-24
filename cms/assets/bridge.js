// Runs inside a site's preview page, framed by the CMS's page editor. Editors type into text on
// the page, use a small toolbar on the selected component, and the CMS keeps its form in step:
// it saves, checks and undoes as it does for the form. The bridge itself never saves.
//
// The site marks each component's root element with data-sg-component="<id>" (components inside
// components work the same) and each element that shows one field with data-sg-field="<name>",
// or "<group>/<index>/<field>" inside a group. An element marked data-sg-empty shows a gap for
// an empty field; typing replaces it. Only fields the CMS names as text, long text or rich text
// are typed in place; a picture the CMS names as media offers its picker and cropping, and the rest
// open in the form. An element marked data-sg-item="<id>" (and data-sg-item-name) shows a shared item:
// it says so and offers to open the item.
//
// A component is dragged by its name in the toolbar. It can go beside any component whose region
// takes it. To let it go into an empty region too, mark the element that holds a region's
// components with data-sg-region="<region>".
//
// Messages are {sitegore: true, type, …}, and go only to and from the CMS this script came from:
//   to the CMS    ready | scrolled {y} | select {component, field, inPage} | editing {on}
//                 edit {component, field, value} | paste {html, text, component, field, room, inCell} | act {action, component}
//                 act {action: "media" | "crop", component, field} | act {action: "item", item}
//                 act {action: "move", component, region, before} | wide, when pasted cells make a table too wide
//   from the CMS  model {fields, parts, regions, formats, icons, limits} | highlight {component, scroll} | scroll {y} | insert {html}
(() => {
  const cms = new URL(document.currentScript.src).origin;
  if (window.parent === window) return;
  const send = (message) => window.parent.postMessage({ sitegore: true, ...message }, cms);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const safe = (href) => /^(https?:\/\/|mailto:|tel:|#|\/(?!\/))\S*$/i.test(href);

  /** "<component> <field>" → "text" | "textarea" | "rich" | "media"; and per component {name, up, down, parent,
   *  add, region, goes}, where `region` is the key of the region it is in and `goes` those that can take it. */
  let fields = {};
  let parts = {};
  /** "<parent component or nothing> <region>" → the IDs of the components in it, in order. */
  let regions = {};
  /** "<component> <field>" → the formats a rich-text field allows, space-separated. */
  let formats = {};
  /** "<component> <field>" → the icons a rich-text field offers, as {label, html}. */
  let icons = {};
  /** "<component> <field>" → the most characters the field holds. */
  let limits = {};
  let active = "";
  /** The text being typed: {element, id, field, kind}. */
  let editing = null;
  /** Whether the text's toolbar shows the tools of the table the caret is in. */
  let onTable = false;

  const style = document.createElement("style");
  style.textContent = `
    [data-sg-component] { cursor: pointer; }
    [data-sg-component]:hover:not(:has([data-sg-component]:hover)) { outline: 2px solid #c8102e66; outline-offset: -2px; }
    [data-sg-component].sg-active { outline: 2px solid #c8102e; outline-offset: -2px; }
    .sg-typing [data-sg-field].sg-text { cursor: text; }
    .sg-typing [data-sg-field].sg-text:hover { background: #c8102e14; }
    [data-sg-field][contenteditable] { outline: 2px dashed #c8102e; outline-offset: 4px; cursor: text; }
    [data-sg-field][contenteditable]:empty { display: inline-block; min-width: 3em; }
    .sg-dragging, .sg-dragging * { cursor: grabbing !important; user-select: none !important; }
    .sg-dragging [data-sg-component] { outline: none !important; }
    .sg-dragging .sg-dragged { opacity: .35; }
    .sg-dragging .sg-room { outline: 1px dashed #c8102e; outline-offset: 3px; min-height: 44px; }`;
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
    .icon { min-width: 40px; font-size: 20px; background: #fff; border-right: 1px solid #c9ced6; }
    .icon:hover { background: #ffd9de; }
    .grip { cursor: grab; touch-action: none; user-select: none; }
    .grip:hover { color: #fff; }
    .bar.held { opacity: 0; pointer-events: none; }
    .drop, .ghost { position: fixed; z-index: 2147483647; pointer-events: none; background: #c8102e; color: #fff; font: 600 12px/1 system-ui, sans-serif; border-radius: 3px; }
    .drop.into { background: #c8102e26; outline: 2px solid #c8102e; }
    .drop span { position: absolute; left: 0; top: 0; padding: 5px 8px; background: #c8102e; border-radius: 3px; white-space: nowrap; }
    .ghost { padding: 9px 12px; background: #1c1e21; box-shadow: 0 6px 20px #0005; border-radius: 6px; }
    .drop[hidden], .ghost[hidden] { display: none; }
  </style><div class="bar" role="toolbar" aria-label="Component" hidden></div><div class="bar" role="toolbar" aria-label="Text" hidden></div>
    <div class="bar" role="toolbar" aria-label="Picture or shared item" hidden></div><div class="drop" hidden></div><div class="ghost" hidden></div>`;
  const [dropMark, ghost] = $$(".drop, .ghost", shadow);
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
    if (drag) return;
    const part = parts[active];
    // While text is typed, the text's own tools are enough; the component's would cover the words.
    componentBar.hidden = !part || !!editing;
    if (componentBar.hidden) return;
    const act = (action) => () => { stopText(); send({ type: "act", action, component: active }); };
    const name = document.createElement("b");
    name.textContent = `⠿ ${part.name}`;
    name.className = "grip";
    name.title = `Drag to move ${part.name}`;
    name.addEventListener("pointerdown", holdComponent);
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

  // ---- Dragging the selected component ----

  /** The component held by its name: {id, element, x, y, moving, spot, over, since}. */
  let drag = null;

  const partOf = (element) => parts[element.dataset.sgComponent];
  const keyOf = (region) => `${idOf(region)} ${region.dataset.sgRegion}`;
  const isShown = (element) => !!element && element.getBoundingClientRect().height > 0 && element.checkVisibility();
  /** The components of a region that show on the page, without the one being dragged. */
  const shownIn = (key) => (regions[key] ?? []).filter((id) => id !== drag.id).map(find).filter(isShown);

  /** The place before or after component `near`, on the side the pointer is. */
  const beside = (near, x, y) => {
    const key = partOf(near).region;
    const box = near.getBoundingClientRect();
    const across = shownIn(key).some((other) => {
      const b = other.getBoundingClientRect();
      return other !== near && b.top < box.bottom - 4 && b.bottom > box.top + 4 && (b.left >= box.right - 4 || b.right <= box.left + 4);
    });
    const after = across ? x > box.left + box.width / 2 : y > box.top + box.height / 2;
    const order = regions[key].filter((id) => id !== drag.id);
    const at = order.indexOf(near.dataset.sgComponent) + (after ? 1 : 0);
    // Where it already is: nothing to show, nothing to do.
    if (key === parts[drag.id].region && at === regions[key].indexOf(drag.id)) return null;
    return { key, before: order[at] ?? "", near, after, across };
  };

  const nearest = (elements, x, y) => {
    const far = (e) => { const b = e.getBoundingClientRect(); return Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)); };
    return elements.reduce((best, e) => (!best || far(e) < far(best) ? e : best), null);
  };

  /** Where the dragged component would land from the pointer's place, or null for nowhere. */
  const spotAt = (x, y) => {
    const goes = parts[drag.id].goes;
    const under = document.elementFromPoint(x, y);
    const into = (key, region) => {
      const near = nearest(shownIn(key), x, y);
      if (near) return beside(near, x, y);
      return key === parts[drag.id].region ? null : { key, before: "", region };
    };
    const chain = [];
    for (let c = componentOf(under); c; c = componentOf(c.parentElement)) if (partOf(c)) chain.push(c);
    if (chain.some((c) => c.dataset.sgComponent === drag.id)) return null;
    // The top and bottom edge of a component always mean beside it, the outermost first.
    for (const c of [...chain].reverse()) {
      const box = c.getBoundingClientRect();
      const edge = Math.min(16, box.height / 4);
      if ((y < box.top + edge || y > box.bottom - edge) && goes.includes(partOf(c).region)) return beside(c, x, y);
    }
    const marked = $$("[data-sg-region]").filter((r) => goes.includes(keyOf(r)) && isShown(r));
    for (const c of chain) {
      const inside = marked.filter((r) => componentOf(r) === c);
      const region = inside.find((r) => r.contains(under)) ?? (inside.length === 1 ? inside[0] : null);
      if (region) return into(keyOf(region), region);
      if (goes.includes(partOf(c).region)) return beside(c, x, y);
    }
    const page = marked.find((r) => !componentOf(r) && r.contains(under));
    if (page) return into(keyOf(page), page);
    const near = nearest(goes.filter((key) => key.startsWith(" ")).flatMap(shownIn), x, y);
    return near && beside(near, x, y);
  };

  const showSpot = () => {
    const { spot } = drag;
    dropMark.hidden = !spot;
    if (!spot) return;
    const box = (spot.near ?? spot.region).getBoundingClientRect();
    const edge = spot.after ? 1 : 0;
    const [left, top, width, height] = !spot.near ? [box.left, box.top, box.width, box.height]
      : spot.across ? [box.left + edge * box.width - 2, box.top, 4, box.height]
      : [box.left, box.top + edge * box.height - 2, box.width, 4];
    Object.assign(dropMark.style, { left: `${left}px`, top: `${Math.min(Math.max(top, 0), innerHeight - 4)}px`, width: `${width}px`, height: `${height}px` });
    dropMark.classList.toggle("into", !spot.near);
    const outer = parts[spot.key.split(" ")[0]];
    const label = document.createElement("span");
    label.textContent = outer ? `In ${outer.name}` : "";
    dropMark.replaceChildren(...(outer ? [label] : []));
  };

  /** Runs on every frame of a drag: scrolls near the edges, opens what the pointer rests on, finds the spot. */
  const follow = () => {
    if (!drag?.moving) return;
    const { x, y } = drag;
    const pull = y < 60 ? y - 60 : y > innerHeight - 60 ? y - innerHeight + 60 : 0;
    if (pull) scrollBy({ top: Math.max(-20, Math.min(20, pull / 3)), behavior: "instant" });
    const closed = document.elementFromPoint(x, y)?.closest("details:not([open])") ?? null;
    if (closed !== drag.over) Object.assign(drag, { over: closed, since: performance.now() });
    if (closed && !drag.element.contains(closed) && performance.now() - drag.since > 500) closed.open = true;
    drag.spot = spotAt(x, y);
    showSpot();
    ghost.style.left = `${Math.min(x + 14, innerWidth - ghost.offsetWidth - 4)}px`;
    ghost.style.top = `${Math.min(y + 14, innerHeight - ghost.offsetHeight - 4)}px`;
    requestAnimationFrame(follow);
  };

  const holdComponent = (event) => {
    if (event.button !== 0 || !parts[active]?.goes) return;
    event.preventDefault();
    window.focus(); // for Escape
    componentBar.setPointerCapture(event.pointerId);
    drag = { id: active, element: find(active), x: event.clientX, y: event.clientY, moving: false, spot: null, over: null, since: 0 };
  };

  const letGo = (drop) => {
    if (!drag) return;
    const { id, element, spot, moving } = drag;
    drag = null;
    dropMark.hidden = ghost.hidden = true;
    componentBar.classList.remove("held");
    document.documentElement.classList.remove("sg-dragging");
    for (const e of $$(".sg-room, .sg-dragged")) e.classList.remove("sg-room", "sg-dragged");
    if (drop && moving && spot) {
      // Shown at once where the page allows it; the CMS then draws the page again.
      if (spot.near?.parentElement === element.parentElement) spot.near[spot.after ? "after" : "before"](element);
      send({ type: "act", action: "move", component: id, region: spot.key, before: spot.before });
    }
    showComponentBar();
  };

  componentBar.addEventListener("pointermove", (event) => {
    if (!drag) return;
    if (!drag.moving && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
    Object.assign(drag, { x: event.clientX, y: event.clientY });
    if (drag.moving) return;
    drag.moving = true;
    offer(null);
    componentBar.classList.add("held");
    document.documentElement.classList.add("sg-dragging");
    drag.element.classList.add("sg-dragged");
    for (const region of $$("[data-sg-region]")) region.classList.toggle("sg-room", parts[drag.id].goes.includes(keyOf(region)));
    ghost.textContent = parts[drag.id].name;
    ghost.hidden = false;
    follow();
  });
  componentBar.addEventListener("pointerup", () => {
    if (drag?.moving) drag.spot = spotAt(drag.x, drag.y);
    letGo(true);
  });
  componentBar.addEventListener("pointercancel", () => letGo(false));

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
      const act = (action) => () => send({ type: "act", action, component: idOf(picture), field: picture.dataset.sgField });
      // An empty field shows a gap, which has nothing to crop.
      const crop = picture.matches("[data-sg-empty]") ? [] : [button("Crop the picture and choose what stays visible", "Crop", act("crop"))];
      offerBar.replaceChildren(name, button("Choose another picture", "Change picture", act("media")), ...crop);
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

  const limitOf = ({ id, field }) => limits[`${id} ${field}`];
  const lengthOf = (typing) => (typing.kind === "rich" ? typing.element.textContent : read(typing)).length;
  /** How many characters fit in place of `range` in the text being typed; Infinity without a limit. */
  const roomFor = (range) => (limitOf(editing) ?? Infinity) - lengthOf(editing) + range.cloneContents().textContent.length;

  /** The count of a limited text, for its tools: "12 of 60". */
  const countOf = () => {
    const limit = limitOf(editing);
    if (!limit) return [];
    const count = document.createElement("b");
    count.textContent = `${lengthOf(editing)} of ${limit}`;
    return [count];
  };

  const showTextBar = () => {
    textBar.hidden = !editing || (editing.kind !== "rich" && !limitOf(editing));
    if (textBar.hidden) return;
    if (editing.kind !== "rich") { textBar.replaceChildren(...countOf()); return place(); }
    const { element } = editing;
    const offeredTools = sitegoreTables.tools(element);
    if (onTable && offeredTools) {
      textBar.replaceChildren(button("Back to the formats", "‹", () => { onTable = false; showTextBar(); }), ...offeredTools.map(({ action, label, pressed, disabled }) => {
        const tool = button(label, label, () => { sitegoreTables.act(element, action); showTextBar(); });
        if (pressed !== undefined) tool.setAttribute("aria-pressed", String(pressed));
        tool.disabled = disabled;
        return tool;
      }));
      return place();
    }
    const command = (name, value) => () => document.execCommand(name, false, value);
    const tools = [["bold", "B", "Bold"], ["italic", "I", "Italic"], ["underline", "U", "Underline"],
      ["insertUnorderedList", "•", "Bulleted list"], ["insertOrderedList", "1.", "Numbered list"]].map(([name, text, label]) => {
      const tool = button(label, text, () => { command(name)(); showTextBar(); });
      tool.setAttribute("aria-pressed", String(document.queryCommandState(name)));
      return tool;
    });
    // A cell of a table holds no headings.
    if (!offeredTools) tools.push(button("Heading", "H", () => { document.execCommand("formatBlock", false, document.queryCommandValue("formatBlock") === "h2" ? "p" : "h2"); showTextBar(); }));
    tools.push(button("Link", "Link", showLinkInput));
    tools.push(button("Table", "Table", () => { if (!sitegoreTables.cellAt(element)) sitegoreTables.insert(element); onTable = true; showTextBar(); }));
    const own = `${editing.id} ${editing.field}`;
    const allowed = formats[own]?.split(" ");
    const NEEDS = { Bold: "bold", Italic: "italic", Underline: "underline", "Bulleted list": "bullet_list", "Numbered list": "ordered_list", Heading: "heading", Link: "link", Table: "table" };
    textBar.replaceChildren(...tools.filter((t) => !allowed || allowed.includes(NEEDS[t.title])), ...(icons[own]?.length ? [button("Icon", "Icon", () => showIcons(icons[own]))] : []), ...countOf());
    place();
  };

  const showIcons = (offered) => {
    textBar.replaceChildren(button("Back to the formats", "‹", showTextBar), ...offered.map(({ label, html }) => {
      const choice = button(label, "", () => { document.execCommand("insertHTML", false, html); showTextBar(); });
      choice.className = "icon";
      choice.innerHTML = html;
      return choice;
    }));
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
    if (kind === "rich") sitegoreTables.repair(element);
    onTable = false;
    typing.onInput = (event) => {
      if (kind === "rich") {
        if (event.inputType?.startsWith("history")) sitegoreTables.undone(element);
        sitegoreTables.repair(element);
      }
      send({ type: "edit", component: id, field: typing.field, value: read(typing) });
      if (limitOf(typing)) showTextBar();
    };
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
    const { element, onInput, kind } = editing;
    editing = null;
    element.removeEventListener("input", onInput);
    element.removeAttribute("contenteditable");
    if (kind === "rich") sitegoreTables.release(element);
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
    if (drag && event.key === "Escape") { event.preventDefault(); return letGo(false); }
    if (event.composedPath().includes(host)) return;
    if (editing) {
      // Space in a summary would open or close its details instead of typing.
      if (event.key === "Tab" && editing.kind === "rich" && !event.ctrlKey && !event.altKey && !event.metaKey && sitegoreTables.step(editing.element, event.shiftKey)) event.preventDefault();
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
    // Nothing more goes into a full field. The CMS refuses what a keyboard still gets past this.
    if (!editing || !limitOf(editing) || !event.inputType.startsWith("insert")) return;
    // Plain-text fields name no target range; there, the selection is what the text replaces.
    const [target] = event.getTargetRanges();
    const range = target ? document.createRange() : getSelection().getRangeAt(0);
    if (target) { range.setStart(target.startContainer, target.startOffset); range.setEnd(target.endContainer, target.endOffset); }
    const newLine = editing.kind === "textarea" && /^insert(LineBreak|Paragraph)$/.test(event.inputType);
    const text = event.data ?? event.dataTransfer?.getData("text/plain") ?? (newLine ? "\n" : "");
    if (text.length > roomFor(range)) event.preventDefault();
  }, true);

  // A field takes only what it allows: plain text, or rich text the CMS has cleaned.
  document.addEventListener("paste", (event) => {
    if (!editing) return;
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    const room = roomFor(getSelection().getRangeAt(0));
    if (editing.kind !== "rich") return document.execCommand("insertText", false, (editing.kind === "text" ? text.replace(/\s*\n\s*/g, " ") : text).slice(0, Math.max(0, room)));
    send({ type: "paste", html: event.clipboardData.getData("text/html"), text, component: editing.id, field: editing.field, room, inCell: !!sitegoreTables.cellAt(editing.element) });
  }, true);
  document.addEventListener("drop", (event) => { if (editing) event.preventDefault(); }, true);
  document.addEventListener("selectionchange", () => { if (editing?.kind === "rich" && !shadow.activeElement) showTextBar(); });

  window.addEventListener("message", (event) => {
    if (event.origin !== cms || event.source !== window.parent || !event.data?.sitegore) return;
    const { data } = event;
    if (data.type === "model") {
      letGo(false);
      ({ fields, parts, regions = {}, formats = {}, icons = {}, limits = {} } = data);
      for (const element of $$("[data-sg-field]")) element.classList.toggle("sg-text", typed(element));
      showComponentBar();
    }
    // The editor's own click already selected it; scrolling now would move the page under them.
    if (data.type === "highlight" && data.component !== active) activate(data.component, data.scroll);
    if (data.type === "highlight" && !data.component) activate("");
    if (data.type === "scroll") window.scrollTo(0, data.y);
    if (data.type === "insert" && editing) {
      // As in the form: pasted blocks take the place of an empty heading.
      const at = document.getSelection().anchorNode, heading = (at?.nodeType === 1 ? at : at?.parentElement)?.closest("h1, h2, h3, h4, h5, h6");
      if (/^<(p|h\d|ul|ol|blockquote)>/.test(data.html) && heading && !heading.textContent.trim()) document.execCommand("formatBlock", false, "p");
      if (!sitegoreTables.paste(editing.element, data.html)) send({ type: "wide" });
    }
  });
  addEventListener("resize", place);
  addEventListener("scroll", () => { place(); send({ type: "scrolled", y: scrollY }); }, { passive: true });
  new ResizeObserver(place).observe(document.body);
  send({ type: "ready" });
})();
