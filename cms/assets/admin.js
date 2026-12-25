// The admin without this script is plain forms and links. This adds what a browser has to do:
// saving while you type, swapping pages in place, rich text, dragging, uploads and the preview.
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const csrf = () => $('meta[name="csrf"]').content;
  /** Keeps a request on the site this page is about, whatever another tab does. */
  const onSite = (path) => {
    const site = $('meta[name="site"]')?.content;
    if (!site) return path;
    const url = new URL(path, location.href);
    url.searchParams.set("site", site);
    return url.pathname + url.search;
  };
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };

  // ---- Messages ----

  /** What only a screen reader is told, such as how many rows a search found. */
  const said = el("p", { className: "only-read" });
  said.setAttribute("role", "status");
  document.body.append(said);

  let toastTimer;
  /** Shows `text`, with a link when there is something to do elsewhere: such a message stays. */
  const toast = (text, bad = false, link) => {
    $(".toast")?.remove();
    const note = el("p", { className: bad ? "toast bad" : "toast", role: bad ? "alert" : "status" }, text, ...(link ? [" ", link] : []));
    document.body.append(note);
    clearTimeout(toastTimer);
    if (!link) toastTimer = setTimeout(() => note.remove(), bad ? 9000 : 4000);
  };

  /** Shows a dialog made of `content` and resolves with the value it closes with. */
  const modal = (content, className = "") => new Promise((resolve) => {
    const dialog = el("dialog", { className }, content);
    document.body.append(dialog);
    const title = $("h2, p", content);
    if (title) { title.id = "dialog-title"; dialog.setAttribute("aria-labelledby", title.id); }
    dialog.addEventListener("close", () => { dialog.remove(); resolve(dialog.returnValue); });
    dialog.showModal();
  });

  /** Asks before doing something. The button says what it does, as the one that was pressed did. */
  const ask = async (question, action) => {
    const form = el("form", { method: "dialog" }, el("p", { textContent: question }),
      el("div", { className: "row" }, el("button", { value: "yes", className: "primary", textContent: action }), el("button", { value: "", className: "quiet", textContent: "Cancel" })));
    return (await modal(form, "ask")) === "yes";
  };

  const parse = (html) => new DOMParser().parseFromString(html, "text/html");
  const errorIn = (doc) => $("[data-error]", doc)?.textContent ?? "The CMS did not answer. Try again in a moment.";

  // ---- Swapping in the page a form post led to ----

  const openIds = () => new Set($$("details[id][open]").map((d) => d.id));

  // ---- Keeping the keyboard's place when the page is swapped ----

  const FILLABLE = 'input:not([type="hidden"], [type="file"]), select:not([data-block], [data-add-item]), textarea:not([hidden]), .rich-body';
  const fieldName = (control) => control.name || control.closest("[data-field]")?.dataset.field || "";
  const fieldNames = () => new Set($$("#main [name], #main [data-field]").map((node) => node.name || node.dataset.field));
  const doButton = (value) => $$('#main button[name="do"]').find((b) => b.value === value && !b.disabled);

  /** The button to stand on after `button` did its work: itself, where its row went, or a neighbour. */
  const nextStop = (button) => {
    const row = /^([a-z-]+):(.+)\.(\d+)$/.exec(button.value);
    if (row && /(up|down)$/.test(row[1])) {
      const to = `${row[2]}.${Number(row[3]) + (row[1].endsWith("up") ? -1 : 1)}`;
      return doButton(`${row[1]}:${to}`) ?? doButton(`${row[1].endsWith("up") ? row[1].replace(/up$/, "down") : row[1].replace(/down$/, "up")}:${to}`);
    }
    if (row && /(remove|drop)$/.test(row[1])) {
      return doButton(button.value) ?? doButton(`${row[1]}:${row[2]}.${Number(row[3]) - 1}`) ?? doButton(`${row[1] === "drop" ? "add" : "entry-add"}:${row[2]}`);
    }
    const again = doButton(button.value);
    if (again) return again;
    // Hiding a component leaves a button that shows it, and the other way around.
    const flip = /^(hide|show):(.+)$/.exec(button.value);
    return flip && doButton(`${flip[1] === "hide" ? "show" : "hide"}:${flip[2]}`);
  };

  /** Puts the focus on the first field a button added, or else back where it was. */
  const keepPlace = (button, before, beside) => {
    if (!button) return;
    const added = /(^|-)(add|copy)(:|-|$)/.test(button.value) && $$(FILLABLE, $("#main")).find((control) => !before.has(fieldName(control)));
    if (added) {
      for (let up = added; up; up = up.parentElement) if (up.matches("details")) up.open = true;
      added.focus({ preventScroll: true });
      return added.scrollIntoView({ block: "center" });
    }
    const card = beside ? document.getElementById(beside) : null;
    (nextStop(button) ?? (card && $("summary", card)) ?? $(".region .add-menu > summary, .bar .primary, .head .primary"))?.focus({ preventScroll: true });
  };

  /** What to stand on when the component of `button` is gone: the one after it, or before it. */
  const besideOf = (button) => {
    const node = button?.value.startsWith("remove:") && button.closest("[data-node]");
    const next = node && (node.nextElementSibling ?? node.previousElementSibling ?? node.parentElement.closest("[data-node]"));
    return next ? `c-${next.dataset.node}` : "";
  };

  const swap = (doc, url, button) => {
    const before = fieldNames();
    const beside = besideOf(button);
    const samePage = location.pathname === new URL(url).pathname;
    const editor = $("#editor");
    const next = $("#editor", doc);
    const opened = openIds();
    const known = new Set($$("[data-component]").map((c) => c.dataset.component));
    const tab = $('[role="tab"][aria-selected="true"]')?.dataset.tab;
    const scroll = $(".panel")?.scrollTop ?? 0;
    const top = window.scrollY;
    const note = $(".toast", doc);
    note?.remove();

    if (samePage && editor && next) {
      // The preview stays in place, so that it can load behind the page it replaces.
      for (const part of [".bar", ".panel", "#publish"]) $(part, editor).replaceWith($(part, next));
      editor.elements.revision.value = next.elements.revision.value;
      const frame = $("[data-preview]", next);
      if (frame) reloadPreview(frame.getAttribute("src"));
    } else {
      $("#main").replaceWith($("#main", doc));
      $("nav.side").replaceWith($("nav.side", doc));
      document.body.className = doc.body.className;
    }
    document.title = doc.title;
    // A form can lead to another site, or add the second one.
    $('meta[name="site"]')?.remove();
    document.head.append(...$$('meta[name="site"]', doc));
    if (!samePage) history.pushState(null, "", new URL(url).pathname);
    start(document);
    if (samePage) {
      for (const id of opened) document.getElementById(id)?.setAttribute("open", "");
      if (tab) showTab(tab);
      if ($(".panel")) $(".panel").scrollTop = scroll;
      window.scrollTo(0, top);
      const added = $$("[data-component]").find((c) => known.size + 1 === $$("[data-component]").length && !known.has(c.dataset.component));
      if (added) {
        for (const other of $$("[data-component][open]")) other.open = false;
        reveal(added);
      }
      keepPlace(button, before, beside);
    } else {
      window.scrollTo(0, 0);
      ($("#main [autofocus]") ?? $("#main")).focus({ preventScroll: true });
    }
    if (note) toast(note.textContent);
  };

  /** Takes the form token of the session this browser has now. False when that is no news. */
  const renew = async () => {
    const res = await fetch("/admin/account");
    const token = $('meta[name="csrf"]', parse(await res.text()))?.content;
    if (!token || token === csrf()) return false;
    $('meta[name="csrf"]').content = token;
    for (const input of $$('input[name="csrf"]')) input.value = token;
    return true;
  };

  /** Posts, and once more when the member signed in again since the page was opened. */
  const posted = async (post) => {
    const res = await post();
    return [401, 403].includes(res.status) && (await renew()) ? post() : res;
  };

  const send = (form, name, value, accept) => posted(() => {
    const body = new URLSearchParams(new FormData(form));
    if (name) body.set(name, value);
    return fetch(form.getAttribute("action") || location.pathname, { method: "POST", body, headers: { Accept: accept } });
  });

  /** Says why the CMS refused something. */
  const refused = (status, doc) => {
    if (status !== 401) return toast(errorIn(doc), true);
    signedOut = true;
    toast("You are signed out. What you typed is still here, and is saved once you", true, el("a", { href: "/admin/login", target: "_blank", textContent: "sign in again" }));
  };

  /** Whether each time asked for in the publish dialog is filled in. The browser points at one that is not. */
  const timesFilled = (dialog) => $$("label:has(:checked) [data-time]", dialog).every((time) => {
    time.required = true;
    const filled = time.reportValidity();
    time.required = false;
    return filled;
  });

  const submit = async (form, button) => {
    if (button?.matches("#publish [data-publish]") && !timesFilled(button.closest("dialog"))) return;
    if (button?.dataset.confirm && !(await ask(button.dataset.confirm, button.textContent.trim()))) return;
    if (form.matches("[data-autosave]")) {
      if (!button || button.value === "save") { dirty = true; return save(); }
      await settle();
      if (stuck) return;
    }
    if (button) button.disabled = true;
    // The answer replaces the form, so nothing can be typed that it would throw away.
    form.inert = form.matches("[data-autosave]");
    try {
      let res, doc;
      try {
        res = await send(form, button?.name, button?.value, "text/html");
        doc = parse(await res.text());
      } catch { return toast("No connection to the CMS. Nothing was changed.", true); }
      if (!res.ok || !$("#main", doc) || !$('meta[name="csrf"]', doc)) {
        // Opening the dialog again reads what has changed since.
        button?.closest("dialog")?.close();
        return refused(res.status, doc);
      }
      dirty = false;
      stuck = false;
      // A form that comes back without a redirect, such as one with a row added, is not stored yet.
      if (res.redirected) edited = false;
      else if (form.matches("[data-keep]")) edited = true;
      form.inert = false;
      swap(doc, res.url, button);
    } finally {
      form.inert = false;
      if (button) button.disabled = false;
    }
  };

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (form.matches("[data-live]")) { event.preventDefault(); clearTimeout(liveTimer); return liveForm(form); }
    if (event.defaultPrevented || form.method !== "post" || form.action.endsWith("/admin/logout")) return;
    event.preventDefault();
    submit(form, event.submitter);
  });
  window.addEventListener("popstate", () => location.reload());

  // ---- Saving while you type ----

  let dirty = false;
  let stuck = false; // a save was refused; typing again tries once more
  let signedOut = false; // coming back to the window tries again
  let edited = false; // a form with a Save button holds something not stored
  let fromPage = false; // a change is being copied in from typing on the page
  let redraw = false; // something not typed on the page waits to be saved, so the preview must be drawn again
  let running = null;
  let timer;

  const saveState = (text, bad = false) => {
    const state = $("[data-save-state]");
    if (!state) return;
    state.textContent = text;
    state.classList.toggle("bad", bad);
  };

  /** Asks what to do when somebody else saved after this form was opened. False when nobody did. */
  const settleConflict = async (form) => {
    const res = await fetch(form.getAttribute("action"));
    const doc = parse(await res.text());
    const theirs = $("[data-autosave]", doc);
    if (!theirs || theirs.elements.revision.value === form.elements.revision.value) return false;
    const who = theirs.dataset.savedBy;
    const there = new Set($$("[data-component]", theirs).map((c) => c.dataset.component));
    const gone = $$("[data-component]", form).some((c) => !there.has(c.dataset.component));
    const undoable = $("[data-undo]", form);
    const choice = await modal(el("form", { method: "dialog" },
      el("h2", { textContent: "Two versions" }),
      el("p", { textContent: `${who ? `${who} saved this` : "This was saved in another tab"} while you had it open. Your last changes are not saved yet.` }),
      el("p", { className: "hint", textContent: `Keeping yours puts it in place of the other version${undoable ? ", which Undo brings back" : ""}.${gone ? " Components removed there stay removed." : ""}` }),
      el("div", { className: "row" }, el("button", { value: "mine", className: "primary", textContent: "Keep mine" }),
        el("button", { value: "theirs", textContent: "Take the other version" }), el("button", { value: "", className: "quiet", textContent: "Decide later" }))), "ask");
    if (choice === "mine") {
      form.elements.revision.value = theirs.elements.revision.value;
      stuck = false;
      dirty = redraw = true;
    }
    if (choice === "theirs") {
      stuck = dirty = false;
      swap(doc, res.url);
    }
    return true;
  };

  const save = () => {
    clearTimeout(timer);
    if (running) return running;
    const form = $("[data-autosave]");
    if (!form || !dirty) return Promise.resolve();
    running = (async () => {
      dirty = false;
      const loud = redraw;
      redraw = false;
      saveState("Saving…");
      try {
        const res = await send(form, "do", "save", "application/json");
        if (!res.ok) {
          const why = parse(await res.text());
          stuck = true;
          redraw ||= loud;
          saveState("Not saved", true);
          if (res.status !== 409 || !(await settleConflict(form))) refused(res.status, why);
        } else {
          stuck = signedOut = false;
          $(".toast.bad")?.remove();
          const saved = await res.json();
          const changed = form.elements.revision.value !== String(saved.revision);
          form.elements.revision.value = saved.revision;
          if (changed) afterSave(form, saved, loud);
          saveState("Saved");
        }
      } catch {
        dirty = true;
        redraw ||= loud;
        saveState("No connection, trying again", true);
        timer = setTimeout(save, 5000);
        return;
      } finally {
        running = null;
      }
      if (dirty) await save();
    })();
    return running;
  };

  /** Waits until everything typed is stored. */
  const settle = async () => {
    if (running) await running;
    if (stuck) dirty = true;
    if (dirty) await save();
  };

  const afterSave = (form, saved, loud) => {
    const undo = $("[data-undo]", form);
    if (undo) undo.disabled = !saved.undo;
    const live = $(".head .chip.live, .bar .chip.live", form);
    if (live && !$("[data-edited]", form)) live.after(form.id === "editor"
      ? el("a", { className: "chip edited", textContent: "Unpublished edits", href: `${location.pathname}/changes?since=live`, title: "See what is not live yet" })
      : el("span", { className: "chip edited", textContent: "Unpublished edits" }));
    if (form.id === "editor") $(".who .path").textContent = form.elements.slug.value;
    live?.nextElementSibling?.setAttribute("data-edited", "");
    const issues = $("[data-issues]", form);
    if (issues) {
      issues.hidden = saved.problems.length === 0;
      $("ul", issues).replaceChildren(...saved.problems.map((p) => {
        const go = el("button", { type: "button", className: "link", textContent: p.message });
        go.dataset.go = p.at;
        go.dataset.goField = p.field;
        return el("li", {}, go);
      }));
    }
    const publish = $("[data-publish]", form);
    if (publish) publish.disabled = saved.problems.length > 0;
    const wrong = new Set(saved.problems.map((p) => p.at));
    const page = $("[data-page-dot]", form);
    if (page) page.hidden = !wrong.has("");
    for (const c of $$("[data-component]", form)) $(".dot", c).hidden = !wrong.has(c.dataset.component);
    // Text typed on the page is already there; drawing the page again would move it under the cursor.
    if (loud) reloadPreview();
  };

  const isContent = (target) => target.closest("[data-autosave]") && !target.closest("dialog, .banner, fieldset.box, [data-add-item], .rich-tools") && target.type !== "file";
  const touched = (target) => {
    if (target.closest("[data-keep]")) edited = true;
    if (!isContent(target)) return;
    dirty = true;
    if (!fromPage) redraw = true;
    saveState(stuck ? "Not saved" : "Editing…", stuck);
    clearTimeout(timer);
    timer = setTimeout(save, 700);
  };

  document.addEventListener("input", (event) => {
    const { target } = event;
    if (target.matches("[data-title-input]")) $("[data-title]").textContent = target.value;
    if (target.matches("[data-slug-source]")) $("[data-slug]").placeholder = slugify(target.value) || "from the title";
    if (target.closest("form[data-live]") && target.type === "search") { clearTimeout(liveTimer); liveTimer = setTimeout(liveForm, 150, target.form); }
    if (target.matches('[list="site-paths"]')) { clearTimeout(pathTimer); pathTimer = setTimeout(suggestPaths, 150, target.value); }
    if (target.matches(".rich-body")) {
      if (event.inputType?.startsWith("history")) sitegoreTables.undone(target);
      writeRich(target);
    }
    if (target.matches("[data-icon-src]")) showIcon(target);
    if (target.matches("[data-limit]")) showCount(target);
    const card = target.closest("[data-component]");
    if (card && target.name === `c.${card.dataset.component}.title`) $(".excerpt", card).textContent = target.value;
    touched(target);
  });

  // Whoever signs in again in another tab comes back to a saved page.
  window.addEventListener("focus", () => { if (signedOut && stuck) { dirty = true; save(); } });
  window.addEventListener("beforeunload", (event) => { if (dirty || running || stuck || edited) event.preventDefault(); });
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "s" && $("[data-autosave]")) { event.preventDefault(); dirty = true; save(); }
    if ((event.metaKey || event.ctrlKey) && event.key === "s" && $("form[data-keep]")) { event.preventDefault(); const form = $("form[data-keep]"); form.requestSubmit($('button[value="save"]', form)); }
    // Tabs, as the arrow keys work in them everywhere.
    const tab = event.target.closest?.('[role="tab"]');
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!tab || !by) return;
    const tabs = $$('[role="tab"]').filter((t) => t.offsetParent);
    const next = tabs[(tabs.indexOf(tab) + by + tabs.length) % tabs.length];
    showTab(next.dataset.tab);
    next.focus();
  });

  // ---- The preview ----

  let previewY = 0;
  let revealOpen = false; // a component added or duplicated on the page is brought into view there
  const frame = () => $("[data-preview]");
  const tell = (target, message) => target?.contentWindow?.postMessage({ sitegore: true, ...message }, new URL(target.src).origin);

  /** Loads the preview again behind the current one, then puts it in front at the same place. */
  const reloadPreview = (src) => {
    const old = frame();
    if (!old) return;
    $$(".canvas-frame iframe.next").forEach((f) => f.remove());
    const next = el("iframe", { title: old.title, src: src ?? old.src, className: "next" });
    next.style.width = old.style.width;
    next.addEventListener("load", () => {
      // A frame that shows a component just added has already scrolled to it.
      if (!("reveal" in next.dataset)) tell(next, { type: "scroll", y: previewY });
      setTimeout(() => {
        if (!next.isConnected) return;
        next.dataset.preview = "";
        next.classList.remove("next");
        old.remove();
        highlight(false);
      }, 60);
    });
    old.after(next);
  };

  const highlight = (scroll) => {
    const open = $$("[data-component][open]").at(-1);
    tell(frame(), { type: "highlight", component: open?.dataset.component ?? "", scroll });
  };

  window.addEventListener("message", (event) => {
    // A preview loading behind the current one is a frame too: it asks for the model before it shows.
    const from = $$(".canvas-frame iframe").find((f) => f.contentWindow === event.source);
    if (!event.data?.sitegore || !from || event.origin !== new URL(from.src).origin) return;
    const now = frame();
    const { type } = event.data;
    if (type === "ready") {
      if (from === now) tell(from, { type: "scroll", y: previewY });
      tell(from, { type: "model", ...pageModel() });
      const open = $$("[data-component][open]").at(-1);
      tell(from, { type: "highlight", component: open?.dataset.component ?? "", scroll: revealOpen });
      if (revealOpen) from.dataset.reveal = "";
      revealOpen = false;
    }
    if (from !== now) return;
    if (type === "scrolled") previewY = event.data.y;
    if (type === "select") goTo(event.data.component, event.data.field, true, event.data.inPage);
    if (type === "edit") editFromPage(event.data);
    if (type === "paste") {
      const html = cleanPasted(event.data.html, event.data.text, rulesOf($(".rich-body", fieldBox(event.data.component, event.data.field))), event.data.inCell);
      if (hasRoom(html, event.data.room)) tell(now, { type: "insert", html });
    }
    if (type === "wide") tooWide();
    if (type === "act") actFromPage(event.data);
  });

  // ---- Editing on the page ----

  /** The form's box for a field the page marks: `title`, `intro`, or `cards/0/title` in a component. */
  const fieldBox = (component, field) => {
    const find = (n) => document.querySelector(`#editor [data-field="${CSS.escape(n)}"]`);
    return component ? find(`c.${component}.${field.replaceAll("/", ".")}`) : find(`f.${field.replaceAll("/", ".")}`) ?? find(field);
  };

  /** Names a region to the page: "<component it is in, if any> <region>". */
  const regionKey = (region) => `${region.dataset.parent} ${region.dataset.region}`;

  /** What the page may edit in place, and what its component tools may do. */
  const pageModel = () => {
    const fields = {};
    const formats = {};
    const icons = {};
    const limits = {};
    for (const box of $$("#editor [data-field]")) {
      const kind = $(".rich-body", box) ? "rich" : $(":scope > textarea", box) ? "textarea" : $(":scope > input:not([type]):not([list])", box) ? "text"
        : $('[data-media="image"]', box) ? "media" : "";
      if (!kind) continue;
      const own = /^c\.([^.]+)\.(.+)$/.exec(box.dataset.field);
      const [id, path] = own ? [own[1], own[2]] : ["", box.dataset.field.replace(/^f\./, "")];
      const key = `${id} ${path.replaceAll(".", "/")}`;
      fields[key] = kind;
      const limited = kind !== "media" && $("[data-limit]", box);
      if (limited) limits[key] = Number(limited.dataset.limit);
      if (kind !== "rich") continue;
      const rules = rulesOf($(".rich-body", box));
      formats[key] = rules.formats.join(" ");
      icons[key] = rules.icons.map((icon) => ({ label: icon.label, html: iconHtml(icon.id, rules) }));
    }
    const regions = {};
    for (const region of $$("#editor [data-region]")) regions[regionKey(region)] = [...$(":scope > [data-components]", region).children].map((node) => node.dataset.node);
    const parts = {};
    for (const card of $$("#editor [data-component]")) {
      const node = card.closest("[data-node]");
      parts[card.dataset.component] = {
        name: $("summary b", card).textContent, up: !!node.previousElementSibling, down: !!node.nextElementSibling,
        parent: node.parentElement.closest("[data-node]")?.dataset.node ?? "",
        add: !!$(":scope > .add-menu", node.parentElement.closest("[data-region]")),
        region: regionKey(node.parentElement.closest("[data-region]")),
        goes: $$("#editor [data-region]").filter((region) => fits(node, region)).map(regionKey),
      };
    }
    return { fields, parts, regions, formats, icons, limits };
  };

  /** HTML from the page or the clipboard as the form's rich text keeps it, with library links made relative. */
  const cleanBlocks = (html, pasted) => {
    const doc = parse(html);
    if (pasted) tidyPasted(doc.body);
    for (const a of $$("a[href]", doc)) {
      const href = a.getAttribute("href");
      if (href.startsWith(`${location.origin}/media/`)) a.setAttribute("href", href.slice(location.origin.length));
    }
    return blocksOf(doc.body, false);
  };
  const cleanHtml = (html, text, rules) => {
    if (!html) return el("div", { textContent: text ?? "" }).innerHTML.replace(/\n/g, "<br>");
    const box = el("div", {}, ...drawn(allowOnly(cleanBlocks(html, true), rules), rules));
    return box.children.length === 1 && box.firstChild.tagName === "P" ? box.firstChild.innerHTML : box.innerHTML;
  };

  /** Pasted `html` as the place it lands in takes it: `inCell`, a cell of a table takes no headings
   *  or quotes, and cells copied elsewhere only when nothing comes with them. */
  const cleanPasted = (html, text, rules, inCell) => {
    const without = (...names) => ({ ...rules, formats: rules.formats.filter((f) => !names.includes(f)) });
    const clean = cleanHtml(html, text, inCell ? without("heading", "blockquote") : rules);
    return inCell && !sitegoreTables.isTable(clean) ? cleanHtml(html, text, without("heading", "blockquote", "table")) : clean;
  };

  const editFromPage = ({ component, field, value }) => {
    const box = fieldBox(component, field);
    if (!box) return;
    const body = $(".rich-body", box);
    const control = body ?? $(":scope > input, :scope > textarea", box);
    const rules = rulesOf(body);
    if (body) draw(body, allowOnly(cleanBlocks(value), rules), rules);
    else control.value = value;
    fromPage = true;
    control.dispatchEvent(new Event("input", { bubbles: true }));
    fromPage = false;
  };

  /** A component tool pressed on the page: the same as its button in the form. */
  const actFromPage = async ({ action, component, field, item, region, before }) => {
    const form = $("[data-autosave]");
    if (!form) return;
    if (action === "undo") { const undo = $("[data-undo]", form); return undo && !undo.disabled && submit(form, undo); }
    if (action === "parent") return goTo(component);
    // A shared item opens beside the page, which stays as it is.
    if (action === "item") return window.open(`/admin/items/${encodeURIComponent(item)}`, "_blank");
    if (action === "media" || action === "crop") {
      const box = $("[data-media]", fieldBox(component, field) ?? document.createElement("div"));
      return box && (action === "crop" ? cropMedia(box) : chooseMedia(box));
    }
    if (action === "move") {
      const unit = document.getElementById(`c-${component}`)?.closest("[data-node]");
      const target = $$("#editor [data-region]").find((r) => regionKey(r) === region);
      if (!unit || !target || !fits(unit, target)) return toast("It does not fit there.", true);
      const list = $(":scope > [data-components]", target);
      list.insertBefore(unit, [...list.children].find((node) => node.dataset.node === before) ?? null);
      return saveMove(unit);
    }
    if (action !== "add") {
      const button = $(`button[name="do"][value="${CSS.escape(`${action}:${component}`)}"]`, form);
      revealOpen = action === "copy";
      return button && submit(form, button);
    }
    const node = document.getElementById(`c-${component}`)?.closest("[data-node]");
    const choices = $$(":scope > .add-menu .add-list button", node?.parentElement.closest("[data-region]") ?? document.createElement("div"));
    if (!choices.length) return toast("Nothing more fits here.", true);
    const list = el("div", { className: "add-list" }, ...choices.map((choice) => {
      const parts = choice.value.split(":");
      if (parts.length === 3) parts.push("");
      return el("button", { value: [...parts, component].join(":"), innerHTML: choice.innerHTML });
    }));
    const form2 = el("form", { method: "dialog" }, el("h2", { textContent: "Add below" }), list,
      el("div", { className: "row" }, el("button", { value: "", className: "quiet", textContent: "Cancel" })));
    const value = await modal(form2, "ask");
    if (!value) return;
    revealOpen = true;
    submit(form, el("button", { name: "do", value }));
  };

  // ---- Finding the place to edit ----

  const showTab = (name) => {
    for (const tab of $$('[role="tab"]')) {
      tab.setAttribute("aria-selected", String(tab.dataset.tab === name));
      tab.tabIndex = tab.dataset.tab === name ? 0 : -1;
    }
    const editor = $("#editor");
    if (!editor) return;
    editor.dataset.view = name;
    if (name !== "preview") for (const pane of $$("[data-pane]")) pane.hidden = pane.dataset.pane !== name;
  };

  const reveal = (component) => {
    component.open = true;
    component.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  /** Opens a component or field in the form. `fromPage` keeps the caret and the phone's view on the page. */
  const goTo = (component, field, quietly, fromPage) => {
    const card = component && document.getElementById(`c-${component}`);
    const box = field ? fieldBox(component, field) : null;
    const place = box ?? card;
    if (!place) return;
    if (!fromPage || $("#editor")?.dataset.view !== "preview") showTab(place.closest("[data-pane]")?.dataset.pane ?? "content");
    if (card && quietly) for (const other of $$("[data-component][open]")) if (other !== card) other.open = false;
    for (let up = place; up; up = up.parentElement) if (up.matches("details")) up.open = true;
    place.scrollIntoView({ block: box ? "center" : "start", behavior: "smooth" });
    if (!fromPage) box?.querySelector('input:not([type="hidden"]), textarea:not([hidden]), select:not([data-block]), [contenteditable]')?.focus({ preventScroll: true });
  };

  document.addEventListener("toggle", (event) => {
    if (event.target.matches?.("[data-component]")) highlight(event.target.open);
  }, true);

  // ---- Rich text: the editor's HTML to Tiptap's JSON and back ----

  const MARKS = { STRONG: "bold", B: "bold", EM: "italic", I: "italic", U: "underline", S: "strike", DEL: "strike", STRIKE: "strike" };
  const isSafe = (href) => /^(https?:\/\/|mailto:|tel:|#|\/(?!\/))\S*$/i.test(href);

  const inlineOf = (node, marks) => {
    if (node.nodeType === 3) {
      const text = node.data.replace(/[ \n\t]+/g, " ");
      return text ? [{ type: "text", ...(marks.length && { marks }), text }] : [];
    }
    if (node.nodeType !== 1) return [];
    if (node.tagName === "BR") return [{ type: "hardBreak" }];
    // The only picture rich text holds is an icon the field offers; allowOnly drops the others.
    if (node.tagName === "IMG") return node.dataset.siteIcon ? [{ type: "icon", ...(marks.length && { marks }), attrs: { id: node.dataset.siteIcon } }] : [];
    let next = marks;
    const mark = MARKS[node.tagName];
    if (mark && !marks.some((m) => m.type === mark)) next = [...marks, { type: mark }];
    if (node.tagName === "A" && isSafe(node.getAttribute("href") ?? "")) next = [...marks.filter((m) => m.type !== "link"), { type: "link", attrs: { href: node.getAttribute("href") } }];
    return [...node.childNodes].flatMap((child) => inlineOf(child, next));
  };

  const HEADINGS = "h1, h2, h3, h4, h5, h6";
  /** Gives what word processors put on the clipboard the tags the rest reads. Google Docs writes bold and
   *  the like as styles, inside a <b> that is not bold; Word writes a list as paragraphs with typed bullets. */
  const tidyPasted = (body) => {
    for (const node of $$("[style]", body)) {
      // Google Sheets writes the bold of a whole cell on the cell.
      if (isBlock(node) && !["B", "TD"].includes(node.tagName)) continue;
      const { fontWeight, fontStyle, textDecorationLine } = node.style;
      const within = (tag) => { const inner = el(tag, {}, ...node.childNodes); node.append(inner); };
      if (textDecorationLine.includes("line-through")) within("s");
      if (textDecorationLine.includes("underline") && !node.closest("a")) within("u");
      if (/italic|oblique/.test(fontStyle)) within("em");
      if (/^(bold|bolder|[6-9]00)$/.test(fontWeight) && !node.closest(HEADINGS)) within("strong");
      if (["B", "STRONG"].includes(node.tagName) && /^(normal|lighter|[1-5]00)$/.test(fontWeight)) node.replaceWith(...node.childNodes);
    }
    // One cell copied from a spreadsheet is its words, not a table.
    for (const table of $$("table", body)) if (table.rows.length === 1 && table.rows[0].cells.length === 1) table.replaceWith(el("div", {}, ...table.rows[0].cells[0].childNodes));
    // Google Docs puts a nested list beside the item it belongs to.
    for (const list of $$(":is(ul, ol) > :is(ul, ol)", body)) if (list.previousElementSibling?.tagName === "LI") list.previousElementSibling.append(list);
    let open = []; // the Word lists the next paragraph may continue, outermost first
    for (const p of $$('p[style*="mso-list"]', body)) {
      const level = Number(/level(\d+)/.exec(p.getAttribute("style"))?.[1] ?? 0);
      if (!level) continue;
      const marker = $('[style*="mso-list:Ignore" i]', p);
      const tag = /^\s*\w+[.)]/.test(marker?.textContent ?? "") ? "OL" : "UL";
      marker?.remove();
      if (p.previousElementSibling !== open[0]?.list) open = [];
      open = open.filter((o) => o.level < level || (o.level === level && o.list.tagName === tag));
      if (open.at(-1)?.level !== level) {
        const list = el(tag);
        if (open.length) open.at(-1).list.lastElementChild.append(list); else p.before(list);
        open.push({ level, list });
      }
      open.at(-1).list.append(el("li", {}, ...p.childNodes));
      p.remove();
    }
  };

  const BLOCKS = "P,H1,H2,H3,H4,H5,H6,UL,OL,LI,BLOCKQUOTE,DIV,SECTION,ARTICLE,TABLE,CAPTION,THEAD,TBODY,TFOOT,TR,TH,TD,PRE,HEADER,MAIN,FOOTER".split(",");
  const isBlock = (node) => node.nodeType === 1 && (BLOCKS.includes(node.tagName) || [...node.children].some(isBlock));

  /** A table with rows of equal length, or null when it is too wide to be one. Merged cells come
   *  apart: the first keeps the text. Header cells are a row at the top or a column at the start.
   *  cms/markup.blood does the same to HTML from agents. */
  const tableOf = (table) => {
    const rows = [];
    const reach = []; // for each column, how many more rows a cell above reaches into
    let width = 0;
    for (const tr of table.rows) {
      const row = [];
      for (const cell of tr.cells) {
        while (reach[row.length] > 0) { reach[row.length]--; row.push({ content: [] }); }
        const at = row.length;
        const head = (cell.tagName === "TH" || tr.parentNode.tagName === "THEAD") && (!rows.length || !at);
        for (let n = 0; n < Math.min(cell.colSpan, sitegoreTables.MOST_COLUMNS + 1); n++) {
          row.push(n ? { head: head && !rows.length, content: [] } : { head, content: blocksOf(cell, true) });
          reach[at + n] = cell.rowSpan - 1;
        }
        width = Math.max(width, at + 1);
      }
      for (const last = reach.findLastIndex((n) => n > 0); row.length <= last;) {
        if (reach[row.length] > 0) reach[row.length]--;
        row.push({ content: [] });
      }
      if (row.length) rows.push(row);
    }
    if (!rows.length || width > sitegoreTables.MOST_COLUMNS) return null;
    return { type: "table", content: rows.map((row) => {
      const all = row.every((cell) => cell.head);
      return { type: "tableRow", content: Array.from({ length: width }, (_, i) => row[i] ?? { head: all, content: [] })
        .map(({ head, content }) => ({ type: head ? "tableHeader" : "tableCell", content: content.length ? content : [{ type: "paragraph" }] })) };
    }) };
  };

  const blocksOf = (parent, flat) => {
    const out = [];
    let line = [];
    const flush = () => {
      if (line.at(-1)?.type === "hardBreak") line.pop();
      if (line.some((n) => n.type !== "text" || n.text.trim())) out.push({ type: "paragraph", content: line });
      line = [];
    };
    for (const node of parent.childNodes) {
      if (["STYLE", "SCRIPT", "TITLE", "META"].includes(node.nodeName)) continue;
      if (!isBlock(node)) { line.push(...inlineOf(node, [])); continue; }
      flush();
      const heading = /^H([1-6])$/.exec(node.tagName);
      // Lists and paragraphs can land inside a heading while editing; they stay what they are.
      if (heading && !flat && ![...node.children].some(isBlock)) {
        const content = inlineOf(node, []).filter((n) => n.type !== "hardBreak");
        if (content.length) out.push({ type: "heading", attrs: { level: Number(heading[1]) > 2 ? 3 : 2 }, content });
      } else if (node.tagName === "UL" || node.tagName === "OL") {
        const items = [...node.children].map((li) => ({ type: "listItem", content: blocksOf(li, true) })).filter((li) => li.content.length);
        if (items.length) out.push({ type: node.tagName === "UL" ? "bulletList" : "orderedList", content: items });
      } else if (node.tagName === "BLOCKQUOTE" && !flat) {
        const content = blocksOf(node, true);
        if (content.length) out.push({ type: "blockquote", content });
      } else if (node.tagName === "TABLE" && !flat) {
        // The words of a table that cannot be one stay, as paragraphs.
        const table = tableOf(node);
        if (table && node.caption) out.push(...blocksOf(node.caption, true));
        out.push(...(table ? [table] : blocksOf(node, true)));
      } else out.push(...blocksOf(node, flat));
    }
    flush();
    return out;
  };

  const TAGS = { paragraph: "p", bulletList: "ul", orderedList: "ol", listItem: "li", blockquote: "blockquote", tableRow: "tr", tableHeader: "th", tableCell: "td", hardBreak: "br", bold: "strong", italic: "em", underline: "u", strike: "s" };
  /** As the kits write it, so that it looks the same here, on the page and once published. */
  const iconOf = (id, rules) => {
    const { label, src } = rules.icons.find((icon) => icon.id === id);
    const img = el("img", { alt: label, src: new URL(src, location.href).href });
    img.dataset.siteIcon = id;
    img.setAttribute("style", "display:inline;width:1em;height:1em;object-fit:contain;vertical-align:-.15em");
    return img;
  };
  const iconHtml = (id, rules) => iconOf(id, rules).outerHTML;
  /** `json` as DOM nodes. Its icons must be the field's: see allowOnly. */
  const drawn = (json, rules) => json.map((n) => nodeOf(n, rules));
  const draw = (body, json, rules) => {
    body.replaceChildren(...drawn(json, rules));
    sitegoreTables.repair(body);
  };
  const nodeOf = (json, rules) => {
    if (json.type === "text" || json.type === "icon") {
      return (json.marks ?? []).reduceRight((inner, mark) => {
        const wrap = el(mark.type === "link" ? "a" : TAGS[mark.type]);
        if (mark.type === "link") wrap.setAttribute("href", mark.attrs.href);
        wrap.append(inner);
        return wrap;
      }, json.type === "icon" ? iconOf(json.attrs.id, rules) : document.createTextNode(json.text));
    }
    if (json.type === "table") return sitegoreTables.box(json.content.map((row) => drawn(row.content, rules)));
    // Only an empty cell has a paragraph with nothing in it, which needs something to type on.
    if (json.type === "paragraph" && !json.content?.length) return el("p", {}, el("br"));
    return el(json.type === "heading" ? `h${json.attrs.level}` : TAGS[json.type], {}, ...drawn(json.content ?? [], rules));
  };

  /** The formats and icons that the rich text in `body` may use. */
  const rulesOf = (body) => {
    const { features, icons } = body?.closest("[data-rich]")?.dataset ?? { features: "", icons: "[]" };
    return { formats: features.split(" "), icons: JSON.parse(icons) };
  };

  /** Rich text with only what its field allows: a heading becomes a paragraph, a list its items. */
  const NEEDS = { heading: "heading", bulletList: "bullet_list", orderedList: "ordered_list", blockquote: "blockquote", table: "table" };
  const allowOnly = (nodes, rules) => nodes.flatMap((n) => {
    if (n.type === "icon" && !rules.icons.some((icon) => icon.id === n.attrs.id)) return [];
    if (n.type === "text" || n.type === "icon") {
      const { type, marks: given, ...rest } = n;
      const marks = given?.filter((m) => rules.formats.includes(m.type));
      return [{ type, ...(marks?.length && { marks }), ...rest }];
    }
    const content = n.content && allowOnly(n.content, rules);
    if (n.type === "table" && !rules.formats.includes("table")) return content.flatMap((row) => row.content).flatMap((cell) => cell.content).filter((block) => block.content?.length);
    if (NEEDS[n.type] && !rules.formats.includes(NEEDS[n.type])) return n.type === "heading" ? [{ type: "paragraph", content }] : content.flatMap((c) => (c.type === "listItem" ? c.content : [c]));
    return [{ ...n, ...(content && { content }) }];
  });

  const writeRich = (body) => {
    sitegoreTables.repair(body);
    const shown = blocksOf(body, false);
    const rules = rulesOf(body);
    const content = allowOnly(shown, rules);
    // A shortcut such as Ctrl+B can add a format the field does not allow: show what is kept.
    if (JSON.stringify(content) !== JSON.stringify(shown)) draw(body, content, rules);
    $("textarea", body.parentElement).value = content.length ? JSON.stringify({ type: "doc", content }) : "";
  };

  // ---- Fields that hold a limited number of characters ----

  // Browsers keep text inputs within their maxlength. Rich text has no such thing, so this does it.
  // The CMS refuses what still gets past, such as text from some phone keyboards.
  const lengthOf = (control) => (control.matches(".rich-body") ? control.textContent : control.value).length;
  const showCount = (control) => {
    const count = $(":scope > [data-count]", control.closest("[data-field]"));
    const [used, limit] = [lengthOf(control), Number(control.dataset.limit)];
    if (!count) return;
    count.textContent = `${used} of ${limit} characters`;
    count.classList.toggle("full", used >= limit);
  };
  const textIn = (html) => parse(html).body.textContent;
  /** Whether pasted `html` fits in `room` characters; says so when it does not. */
  const hasRoom = (html, room) => {
    const over = textIn(html).length - (room ?? Infinity);
    if (over > 0) toast(`That is ${over} characters too long for this field.`, true);
    return over <= 0;
  };
  /** How many characters fit in `body` in place of what is selected there; undefined without a limit. */
  const roomIn = (body, range = document.getSelection().getRangeAt(0)) => body.dataset.limit && Number(body.dataset.limit) - lengthOf(body) + range.cloneContents().textContent.length;

  document.addEventListener("beforeinput", (event) => {
    const body = event.target.closest?.(".rich-body[data-limit]");
    if (!body || !event.inputType.startsWith("insert")) return;
    const text = event.data ?? event.dataTransfer?.getData("text/plain") ?? "";
    const [target] = event.getTargetRanges();
    const range = document.createRange();
    if (target) { range.setStart(target.startContainer, target.startOffset); range.setEnd(target.endContainer, target.endOffset); }
    if (text.length > roomIn(body, range)) event.preventDefault();
  });

  const richEdit = (body, command, value) => {
    body.focus();
    document.execCommand("styleWithCSS", false, false);
    document.execCommand(command, false, value);
    writeRich(body);
    touched(body);
  };

  document.addEventListener("paste", (event) => {
    const body = event.target.closest?.(".rich-body");
    if (!body) return;
    event.preventDefault();
    const html = event.clipboardData.getData("text/html");
    if (!html) {
      const text = event.clipboardData.getData("text/plain");
      return hasRoom(el("p", { textContent: text }).outerHTML, roomIn(body)) && richEdit(body, "insertText", text);
    }
    const clean = cleanPasted(html, "", rulesOf(body), !!sitegoreTables.cellAt(body));
    if (!hasRoom(clean, roomIn(body))) return;
    // The browser would put pasted blocks inside an empty heading instead of in its place.
    const at = document.getSelection().anchorNode, heading = (at?.nodeType === 1 ? at : at?.parentElement)?.closest(HEADINGS);
    if (/^<(p|h\d|ul|ol|blockquote)>/.test(clean) && heading && !heading.textContent.trim()) document.execCommand("formatBlock", false, "p");
    if (!sitegoreTables.paste(body, clean)) return tooWide();
    writeRich(body);
    touched(body);
  });
  const tooWide = () => toast(`A table has at most ${sitegoreTables.MOST_COLUMNS} columns.`, true);

  // Tab goes from cell to cell, and out of the text after the last.
  document.addEventListener("keydown", (event) => {
    const body = event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey && event.target.closest?.(".rich-body");
    if (body && sitegoreTables.step(body, event.shiftKey)) event.preventDefault();
  });

  /** Shows the tools for the table the caret is in, below the text so that nothing moves under the pointer. */
  const showTableTools = (body) => {
    for (const old of $$(".table-tools")) if (old.parentElement !== body?.parentElement) old.remove();
    if (!body) return;
    const offered = sitegoreTables.tools(body);
    const bar = $(".table-tools", body.parentElement);
    if (!offered) return bar?.remove();
    if (!bar) {
      const made = el("div", { className: "rich-tools table-tools", role: "toolbar", ariaLabel: "Table" }, ...offered.map(({ action, label }) => {
        const button = el("button", { type: "button", textContent: label });
        button.dataset.tableAct = action;
        return button;
      }));
      body.after(made);
      return showTableTools(body);
    }
    [...bar.children].forEach((button, i) => {
      button.disabled = offered[i].disabled;
      if (offered[i].pressed !== undefined) button.setAttribute("aria-pressed", String(offered[i].pressed));
    });
  };

  document.addEventListener("selectionchange", () => {
    const node = document.getSelection()?.anchorNode;
    const body = (node?.nodeType === 1 ? node : node?.parentElement)?.closest(".rich-body");
    showTableTools(body);
    if (!body) return;
    const tools = $(".rich-tools", body.parentElement);
    for (const button of $$("[data-cmd]", tools)) button.setAttribute("aria-pressed", String(document.queryCommandState(button.dataset.cmd)));
    const block = document.queryCommandValue("formatBlock").toLowerCase();
    // A cell holds paragraphs and lists: no headings, quotes or other tables.
    const inCell = !!sitegoreTables.cellAt(body);
    for (const tool of $$("[data-block], [data-table]", tools)) tool.disabled = inCell;
    const style = $("[data-block]", tools);
    if (style) style.value = ["h2", "h3", "blockquote"].includes(block) ? block : "p";
  });

  const chooseLink = async (body) => {
    const selection = document.getSelection();
    if (!selection.rangeCount || !body.contains(selection.anchorNode)) return toast("Select the text to link first.");
    const range = selection.getRangeAt(0);
    const current = selection.anchorNode.parentElement.closest("a");
    if (range.collapsed && !current) return toast("Select the text to link first.");
    const input = el("input", { value: current?.getAttribute("href") ?? "", placeholder: "/about or https://…" });
    input.setAttribute("list", "site-paths");
    const pdf = el("button", { type: "button", className: "quiet", textContent: "Choose a PDF…" });
    pdf.addEventListener("click", async () => {
      const chosen = await pickFile("pdf");
      if (chosen) input.value = `/media/${chosen.id}/${encodeURIComponent(chosen.filename)}`;
    });
    const form = el("form", { method: "dialog" },
      el("label", { className: "field" }, el("span", { textContent: "Link to" }), input, el("small", { textContent: "A page, a web address, or a PDF from the library." })),
      el("div", { className: "row" }, el("button", { value: "set", className: "primary", textContent: "Link" }), pdf, el("button", { value: "remove", className: "quiet", textContent: "Remove link" })));
    const choice = await modal(form, "ask");
    if (!choice) return;
    if (current && range.collapsed) range.selectNodeContents(current);
    selection.removeAllRanges();
    selection.addRange(range);
    const href = input.value.trim();
    if (choice === "remove" || !href) return richEdit(body, "unlink");
    if (!isSafe(href)) return toast("Use a path such as /about, or a full https:// address.", true);
    body.focus();
    richEdit(body, "createLink", href);
  };

  const chooseIcon = async (body) => {
    const rules = rulesOf(body);
    const selection = document.getSelection();
    const range = selection.rangeCount && body.contains(selection.anchorNode) ? selection.getRangeAt(0) : null;
    const choices = rules.icons.map((icon) => el("button", { value: icon.id, title: icon.label, className: "quiet" }, iconOf(icon.id, rules)));
    const id = await modal(el("form", { method: "dialog" }, el("h2", { textContent: "Put an icon in the text" }), el("div", { className: "icon-choices" }, ...choices),
      el("div", { className: "row" }, el("button", { value: "", className: "quiet", textContent: "Cancel" }))), "ask");
    if (!id) return;
    body.focus();
    // Without a place in the text, the icon goes at its end.
    if (range) { selection.removeAllRanges(); selection.addRange(range); } else { selection.selectAllChildren(body); selection.collapseToEnd(); }
    richEdit(body, "insertHTML", iconHtml(id, rules));
  };

  // ---- Media ----

  const upload = async (files) => {
    let last = null;
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) { toast(`${file.name} is larger than 10 MB.`, true); continue; }
      toast(`Uploading ${file.name}…`);
      try {
        const res = await posted(() => fetch(onSite(`/admin/media?name=${encodeURIComponent(file.name)}`), { method: "POST", body: file, headers: { "X-CSRF": csrf(), Accept: "application/json", "Content-Type": "application/octet-stream" } }));
        if (!res.ok) { refused(res.status, parse(await res.text())); continue; }
        last = await res.json();
        toast(`Uploaded ${file.name}.`);
      } catch { toast(`${file.name} was not uploaded: no connection.`, true); }
    }
    return last;
  };

  const refreshLibrary = async () => {
    const doc = parse(await (await fetch(onSite(location.href))).text());
    $("#main").replaceWith($("#main", doc));
    start(document);
  };

  const setMedia = (box, id, thumb, pixels = "") => {
    $("input", box).value = id;
    $(".media-now", box).replaceChildren(thumb);
    $("[data-clear-media]", box).hidden = !id;
    // A crop belongs to the picture it was made for.
    const crop = $("[data-crop]", box);
    if (crop) { crop.value = ""; $("[data-crop-media]", box).hidden = !id; }
    box.dataset.pixels = pixels;
    touched($("input", box));
  };

  /** A box that shows the part of a picture an editor chose, as the kits do (see kit/picture.blood). `shape`
   *  is the picture's width by its height. */
  const framed = (src, shape, { x, y, width: w, height: h, focus_x, focus_y }) => {
    const width = `max(${100 / w}cqw, ${(100 * shape) / h}cqh)`, height = `max(${100 / (w * shape)}cqw, ${100 / h}cqh)`;
    const img = el("img", { src, alt: "" });
    Object.assign(img.style, {
      width, height, left: `calc(${((focus_x - x) / w) * 100}cqw - ${focus_x} * ${width})`, top: `calc(${((focus_y - y) / h) * 100}cqh - ${focus_y} * ${height})`,
    });
    return el("div", { className: "framed" }, img);
  };

  const WHOLE = { x: 0, y: 0, width: 1, height: 1, focus_x: 0.5, focus_y: 0.5 };
  const SHAPES = [["Free", 0], ["Wide 16:9", 16 / 9], ["Photo 3:2", 3 / 2], ["Square 1:1", 1], ["Portrait 4:5", 4 / 5], ["Tall 9:16", 9 / 16]];
  const LEAST = 0.04; // of the picture's width or height; less is a slip of the hand
  const clamp = (n, low, high) => Math.min(Math.max(n, low), high);

  /** "1200x800" as two numbers, or null. */
  const sizeOf = (text) => { const [w, h] = (text ?? "").split("x").map(Number); return w > 0 && h > 0 ? [w, h] : null; };

  /** The width and height in pixels of image `id`: `known`, or as the file itself says while the CMS has not measured it. */
  const pixelsOf = async (id, known) => {
    if (sizeOf(known)) return sizeOf(known);
    const whole = el("img", { src: `/media/${id}` });
    await whole.decode();
    return [whole.naturalWidth, whole.naturalHeight];
  };

  /** The largest crop around the focus point of `c` that is `ratio` times as wide as high, both as fractions. */
  const largest = (c, ratio) => {
    const width = Math.max(LEAST, Math.min(1, ratio)), height = Math.max(LEAST, Math.min(1, 1 / ratio));
    return { ...c, width, height, x: clamp(c.focus_x - width / 2, 0, 1 - width), y: clamp(c.focus_y - height / 2, 0, 1 - height) };
  };

  /** Keeps `c` as how the picture in `box` shows, or no crop when it changes nothing. `shape` is the picture's. */
  const keepCrop = (box, c, shape) => {
    const id = $("input", box).value;
    const kept = Object.fromEntries(Object.keys(WHOLE).map((key) => [key, Math.round(c[key] * 1e4) / 1e4]));
    const plain = Object.keys(WHOLE).every((key) => kept[key] === WHOLE[key]);
    $("[data-crop]", box).value = plain ? "" : JSON.stringify({ media: id, ...kept });
    $(".media-now", box).replaceChildren(framed(`/media/${id}?w=480`, shape, c));
    touched($("[data-crop]", box));
  };

  /** Lets the editor crop the picture in `box` and choose the point that stays in view. */
  const cropMedia = async (box) => {
    const id = $("input", box).value;
    const input = $("[data-crop]", box);
    const src = `/media/${id}?w=1600`;
    const picture = el("img", { src, alt: "", draggable: false });
    let pixels;
    try { [pixels] = await Promise.all([pixelsOf(id, box.dataset.pixels), picture.decode()]); } catch { return toast("The picture did not load. Try again in a moment.", true); }
    const shape = pixels[0] / pixels[1];
    let c = { ...WHOLE, ...(input.value && JSON.parse(input.value)) };
    let ratio = 0; // the crop's width by its height, both as fractions; 0 leaves it free
    const meant = sizeOf(box.dataset.size); // the size the field's images are meant to have

    const handle = (name, label) => { const b = el("button", { type: "button", className: `grab ${name}` }); b.dataset.grab = name; b.setAttribute("aria-label", label); return b; };
    const corners = [["nw", "Top left corner"], ["ne", "Top right corner"], ["sw", "Bottom left corner"], ["se", "Bottom right corner"]];
    const edges = [["n", "Top edge"], ["s", "Bottom edge"], ["w", "Left edge"], ["e", "Right edge"]];
    const frame = el("div", { className: "frame" }, ...[...corners, ...edges].map(([name, label]) => handle(name, label)));
    const focus = handle("focus", "Focus point");
    const stage = el("div", { className: "stage" }, picture, frame, focus);
    const shapes = el("select", {}, ...(meant ? [el("option", { value: "meant", textContent: `Default ${meant[0]} × ${meant[1]}` })] : []),
      ...SHAPES.map(([name], i) => el("option", { value: i, textContent: name })), el("option", { value: "typed", textContent: "Typed size", hidden: true }));
    const side = (name) => { const input = el("input", { type: "number", min: 1, inputMode: "numeric", placeholder: "px" }); input.setAttribute("aria-label", `${name} in pixels`); return input; };
    const wide = side("Width"), high = side("Height");
    const told = el("p", { className: "hint told" });
    told.setAttribute("role", "status");
    const previews = el("div", { className: "previews" });
    // A size only gives the crop its shape, so none keeps the dialog from closing.
    const form = el("form", { method: "dialog", noValidate: true },
      el("header", { className: "head" }, el("h2", { textContent: "Crop and focus" }), el("label", {}, el("span", { textContent: "Shape" }), shapes),
        el("div", { className: "sides" }, el("span", { textContent: "Size" }), wide, "×", high)),
      el("p", { className: "hint", textContent: "Drag the corners to crop, or type a size for its shape. Click what must stay visible, such as a face. The file itself does not change, and other places that show it keep their own crop." }),
      stage, told, previews,
      el("div", { className: "row" }, el("button", { value: "use", className: "primary", textContent: "Use this" }), el("button", { value: "", className: "quiet", textContent: "Cancel" }),
        el("button", { type: "button", className: "quiet", textContent: "Show the whole picture", onclick: () => { c = { ...WHOLE }; take("0"); } })));

    /** The typed width by the typed height, or 0 while they are empty, half typed or too far apart. */
    const shapeTyped = () => { const by = +wide.value > 0 && +high.value > 0 ? +wide.value / +high.value : 0; return by >= 1 / 20 && by <= 20 ? by : 0; };

    const draw = (typing = false) => {
      c.focus_x = clamp(c.focus_x, c.x, c.x + c.width);
      c.focus_y = clamp(c.focus_y, c.y, c.y + c.height);
      const at = (n) => `${n * 100}%`;
      Object.assign(frame.style, { left: at(c.x), top: at(c.y), width: at(c.width), height: at(c.height) });
      Object.assign(focus.style, { left: at(c.focus_x), top: at(c.focus_y) });
      frame.classList.toggle("locked", ratio > 0);
      const has = [Math.round(c.width * pixels[0]), Math.round(c.height * pixels[1])];
      const small = +wide.value > has[0] + 1 || +high.value > has[1] + 1;
      const flat = !typing && +wide.value > 0 && +high.value > 0 && !shapeTyped();
      const said = flat ? "One side can be at most 20 times as long as the other, so the crop did not change." : `The crop has ${has[0]} × ${has[1]} pixels of the picture.${small ? ` That is too few for ${wide.value || "?"} × ${high.value || "?"}, so it may look blurry.` : ""}`;
      if (told.textContent !== said) told.textContent = said;
      told.classList.toggle("warn", small || flat);
      previews.replaceChildren(...[["Wide", 5 / 2], ["Square", 1], ["Tall", 3 / 5]].map(([name, by]) => {
        const shown = framed(src, shape, c);
        shown.style.aspectRatio = by;
        return el("figure", {}, shown, el("figcaption", { textContent: name }));
      }));
    };

    /** Moves an edge or corner `grab` to the point (x, y), from the crop `from`. */
    const resize = (grab, from, x, y) => {
      const right = from.x + from.width, bottom = from.y + from.height;
      let left = from.x, top = from.y, r = right, b = bottom;
      if (grab.includes("w")) left = clamp(x, 0, right - LEAST);
      if (grab.includes("e")) r = clamp(x, from.x + LEAST, 1);
      if (grab.includes("n")) top = clamp(y, 0, bottom - LEAST);
      if (grab.includes("s")) b = clamp(y, from.y + LEAST, 1);
      let width = r - left, height = b - top;
      if (ratio) {
        // The corner across stays put, and the picture's edges bound both sides.
        const roomX = grab.includes("w") ? right : 1 - from.x, roomY = grab.includes("n") ? bottom : 1 - from.y;
        width = Math.min(Math.max(width, height * ratio), roomX, roomY * ratio);
        height = width / ratio;
        if (grab.includes("w")) left = right - width;
        if (grab.includes("n")) top = bottom - height;
      }
      Object.assign(c, { x: left, y: top, width, height });
    };
    const move = (from, dx, dy) => Object.assign(c, { x: clamp(from.x + dx, 0, 1 - from.width), y: clamp(from.y + dy, 0, 1 - from.height) });

    const point = (event) => { const r = stage.getBoundingClientRect(); return [(event.clientX - r.left) / r.width, (event.clientY - r.top) / r.height]; };
    let held = null;
    stage.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const grab = event.target.dataset.grab ?? "";
      (grab ? event.target : focus).focus({ preventScroll: true });
      stage.setPointerCapture(event.pointerId);
      const [x, y] = point(event);
      held = { grab, x, y, from: { ...c }, inside: x >= c.x && x <= c.x + c.width && y >= c.y && y <= c.y + c.height, moved: false, at: [event.clientX, event.clientY] };
    });
    stage.addEventListener("pointermove", (event) => {
      if (!held) return;
      if (!held.moved && Math.hypot(event.clientX - held.at[0], event.clientY - held.at[1]) < 4) return;
      held.moved = true;
      const [x, y] = point(event);
      // From where the handle was, so that a press beside its middle does not make it jump.
      const dx = x - held.x, dy = y - held.y, f = held.from;
      if (held.grab === "focus") Object.assign(c, { focus_x: f.focus_x + dx, focus_y: f.focus_y + dy });
      else if (held.grab) resize(held.grab, f, (held.grab.includes("w") ? f.x : f.x + f.width) + dx, (held.grab.includes("n") ? f.y : f.y + f.height) + dy);
      else if (held.inside) move(f, dx, dy);
      draw();
    });
    stage.addEventListener("pointerup", () => {
      if (held && !held.moved && !held.grab && held.inside) { Object.assign(c, { focus_x: held.x, focus_y: held.y }); draw(); }
      held = null;
    });
    stage.addEventListener("pointercancel", () => { if (held) { c = held.from; held = null; draw(); } });
    stage.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      const grab = event.target.dataset.grab;
      if (!step || !grab) return;
      event.preventDefault();
      const [dx, dy] = step.map((n) => n * (event.shiftKey ? 0.05 : 0.01));
      if (grab === "focus") Object.assign(c, { focus_x: c.focus_x + dx, focus_y: c.focus_y + dy });
      else {
        const out = [grab.includes("w") ? -1 : 1, grab.includes("n") ? -1 : 1];
        // With a shape to hold, the other side has to follow, or the crop could only grow.
        const by = ratio ? (dx ? [dx, (dx * out[0] * out[1]) / ratio] : [dy * out[0] * out[1] * ratio, dy]) : [dx, dy];
        resize(grab, { ...c }, (out[0] < 0 ? c.x : c.x + c.width) + by[0], (out[1] < 0 ? c.y : c.y + c.height) + by[1]);
      }
      draw();
    });
    /** Holds the crop to the shape `name` of the list; a new one starts as large as it can be. */
    const take = (name, fits = false) => {
      shapes.value = name;
      const size = name === "meant" ? meant : name === "typed" ? [+wide.value, +high.value] : null;
      if (name !== "typed") [wide.value, high.value] = size ?? ["", ""];
      ratio = (size ? size[0] / size[1] : SHAPES[name][1]) / shape;
      if (ratio && !fits) c = largest(c, ratio);
      draw();
    };
    shapes.addEventListener("change", (event) => { event.stopPropagation(); take(shapes.value); });
    for (const input of [wide, high]) {
      input.addEventListener("change", (event) => { event.stopPropagation(); draw(); });
      input.addEventListener("input", (event) => {
        event.stopPropagation();
        if (shapeTyped()) take("typed"); else draw(true);
      });
    }
    // A crop that has the field's shape keeps it while it is dragged.
    const fits = meant && Math.abs((c.width / c.height) * shape / (meant[0] / meant[1]) - 1) < 0.01;
    take(fits ? "meant" : "0", true);
    if ((await modal(form, "crop")) !== "use") return;
    keepCrop(box, c, shape);
  };

  /** Opens the list at `url` in a dialog. Resolves to what `read` makes of the button that was pressed, or null.
   *  `more` gets the dialog's content and a function that chooses something else. */
  const pickFrom = async (url, className, read, more) => {
    const res = await fetch(onSite(url));
    const doc = parse(await res.text());
    if (!res.ok || !$("[data-list]", doc)) { refused(res.redirected ? 401 : res.status, doc); return null; }
    const content = el("div");
    content.append(...doc.body.childNodes);
    let chosen = null;
    const pick = (choice) => { chosen = choice; content.closest("dialog").close(); };
    content.addEventListener("click", (event) => {
      const button = event.target.closest("[data-pick]");
      if (button) pick(read(button));
    });
    // Enter in the search takes the first one found, and the arrows walk the list.
    content.addEventListener("submit", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      clearTimeout(liveTimer);
      await liveForm(event.target);
      $("[data-pick]", content)?.click();
    });
    content.addEventListener("keydown", (event) => {
      const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!by || !event.target.matches('[type="search"], [data-pick]')) return;
      event.preventDefault();
      const stops = [$('[type="search"]', content), ...$$("[data-pick]", content)];
      stops[Math.min(Math.max(stops.indexOf(event.target) + by, 0), stops.length - 1)].focus();
    });
    more?.(content, pick);
    const closed = modal(content, className);
    $('[type="search"]', content)?.focus();
    await closed;
    return chosen;
  };

  /** Searches for what a field has too many choices to list. */
  const findChoice = (url) => pickFrom(url, "library", (button) => ({ value: button.dataset.pick, label: button.dataset.label, template: button.dataset.template }));

  /** Opens the library to choose an image, a file or a PDF (`kind`); resolves to the choice or null. */
  const pickFile = (kind) => pickFrom(`/admin/media-picker?kind=${kind}`, "library", (button) => (
    { id: button.dataset.pick, filename: $("b", button).textContent, thumb: $(".thumb", button).firstElementChild.cloneNode(true), pixels: button.dataset.pixels }
  ), (content, pick) => {
    content.addEventListener("change", async (event) => {
      if (!event.target.matches("[data-upload]")) return;
      event.stopPropagation();
      const media = await upload(event.target.files);
      if (!media) return;
      const isPdf = media.content_type === "application/pdf";
      if (isPdf && kind === "image") return toast("Choose an image here, not a PDF.", true);
      if (!isPdf && kind === "pdf") return toast("Choose a PDF here, not an image.", true);
      pick({ id: media.id, filename: media.filename, thumb: isPdf ? el("span", { className: "pdf", textContent: media.filename }) : el("img", { src: `/media/${media.id}?w=480`, alt: "" }) });
    });
  });

  const chooseMedia = async (box) => {
    const chosen = await pickFile(box.dataset.media);
    if (!chosen || $("input", box).value === chosen.id) return;
    setMedia(box, chosen.id, chosen.thumb, chosen.pixels);
    const meant = sizeOf(box.dataset.size);
    if (!meant) return;
    // The field's images are meant to have one size, so a new one starts with the crop for it.
    let pixels;
    try { pixels = await pixelsOf(chosen.id, chosen.pixels); } catch { return; }
    if ($("input", box).value !== chosen.id) return;
    const shape = pixels[0] / pixels[1];
    const c = largest(WHOLE, meant[0] / meant[1] / shape);
    keepCrop(box, c, shape);
    if (c.width * pixels[0] + 1 < meant[0] || c.height * pixels[1] + 1 < meant[1]) toast(`This image has ${pixels[0]} × ${pixels[1]} pixels, too few for ${meant[0]} × ${meant[1]}, so it may look blurry.`);
  };

  /** Shows the picture of an icon in Structure as its address is typed. */
  const showIcon = (input) => {
    const row = input.closest("[data-icon-row]");
    const src = input.value.trim();
    const img = $("img", row);
    img.hidden = !src;
    img.src = /^\/(?!media\/)/.test(src) ? row.dataset.site + src : src;
  };
  const chooseIconPicture = async (row) => {
    const chosen = await pickFile("image");
    if (!chosen) return;
    const input = $("[data-icon-src]", row);
    input.value = `/media/${chosen.id}/${encodeURIComponent(chosen.filename)}`;
    showIcon(input);
  };

  for (const type of ["dragover", "dragleave", "drop"]) {
    document.addEventListener(type, async (event) => {
      const zone = event.target.closest?.("[data-drop]");
      if (!zone || !event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      zone.classList.toggle("over", type === "dragover");
      if (type === "drop" && (await upload([...event.dataTransfer.files]))) refreshLibrary();
    });
  }

  // ---- Dragging components ----

  // A component moves with everything inside it: the unit is its [data-node], which lives in a
  // region's [data-components] list. Where it lands is the region under the pointer.
  const levelsIn = (node) => 1 + Math.max(0, ...$$("[data-node]", node).map((inner) => {
    let n = 0;
    for (let up = inner; up && up !== node; up = up.parentElement) if (up.matches("[data-node]")) n++;
    return n;
  }));

  /** Whether `region` may hold `unit`: its type, the room left and how deep it would nest. */
  const fits = (unit, region) => {
    if (unit.contains(region)) return false;
    const list = $(":scope > [data-components]", region);
    if (list === unit.parentElement) return true;
    if (!region.dataset.allows.split(" ").includes($("[data-component]", unit).dataset.type)) return false;
    if (list.children.length >= Number(region.dataset.max)) return false;
    let depth = 1;
    for (let up = region.parentElement; up; up = up.parentElement) if (up.matches("[data-node]")) depth++;
    return depth + levelsIn(unit) - 1 <= 5;
  };

  /** Stores where `unit` now sits in the form. */
  const saveMove = (unit) => {
    const region = unit.parentElement.closest("[data-region]");
    const slot = $("[data-slot]", unit);
    slot.value = region.dataset.region;
    $("[data-parent-input]", unit).value = region.dataset.parent;
    touched(slot);
    // The outline's counts, menus and paths depend on where things sit: draw it again.
    save().then(async () => {
      const res = await fetch(location.pathname, { headers: { Accept: "text/html" } });
      if (res.ok) swap(parse(await res.text()), res.url);
    }).catch(() => {});
  };

  document.addEventListener("pointerdown", (event) => {
    const grip = event.target.closest("[data-grip]");
    if (!grip || event.button !== 0) return;
    event.preventDefault();
    const card = grip.closest("[data-component]");
    const unit = card.closest("[data-node]");
    const from = unit.parentElement;
    const before = unit.nextElementSibling;
    let moved = false;
    const move = (e) => {
      if (!moved && Math.hypot(e.clientY - event.clientY, e.clientX - event.clientX) < 5) return;
      moved = true;
      unit.classList.add("dragging");
      document.body.classList.add("is-dragging");
      const panel = $(".panel");
      const edge = panel.getBoundingClientRect();
      if (e.clientY < edge.top + 50) panel.scrollBy(0, -14);
      if (e.clientY > edge.bottom - 50) panel.scrollBy(0, 14);
      const x = Math.min(Math.max(e.clientX, edge.left + 8), edge.right - 8);
      const region = document.elementFromPoint(x, e.clientY)?.closest("[data-region]");
      for (const r of $$(".region.target")) if (r !== region) r.classList.remove("target");
      if (!region) return;
      const list = $(":scope > [data-components]", region);
      if (!list || !fits(unit, region)) return;
      region.classList.add("target");
      const after = [...list.children].find((n) => n !== unit && e.clientY < n.getBoundingClientRect().top + ($("summary", n)?.offsetHeight ?? n.offsetHeight) / 2);
      if (after !== unit.nextElementSibling || list !== unit.parentElement) list.insertBefore(unit, after ?? null);
    };
    const end = (e) => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
      unit.classList.remove("dragging");
      document.body.classList.remove("is-dragging");
      for (const r of $$(".region.target")) r.classList.remove("target");
      if (e.type === "pointercancel") from.insertBefore(unit, before);
      if (moved && (unit.parentElement !== from || unit.nextElementSibling !== before)) saveMove(unit);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
  });

  // ---- Publishing together ----

  /** Fills the publish dialog with what can go live with the page. False when the CMS did not say. */
  const offerTogether = async (dialog) => {
    const box = $("[data-together]", dialog);
    if (!box) return true;
    try {
      const res = await fetch(box.dataset.together);
      const doc = parse(await res.text());
      if (!res.ok || !$("[data-page-id]", doc)) { toast(errorIn(doc), true); return false; }
      box.replaceChildren(...doc.body.childNodes);
    } catch {
      toast("No connection to the CMS. Nothing was changed.", true);
      return false;
    }
    start(box);
    countTogether(dialog);
    return true;
  };

  /** Shows the shared content of the ticked pages only, and says on the button how much goes along. */
  const countTogether = (dialog) => {
    const below = $$('[name="below"]', dialog);
    const pages = [$("[data-page-id]", dialog).dataset.pageId, ...below.filter((b) => b.checked).map((b) => b.value.split(":")[0])];
    for (const row of $$("[data-shown-on]", dialog)) {
      row.hidden = !row.dataset.shownOn.split(" ").some((id) => pages.includes(id));
      const tick = $("input", row);
      if (tick) tick.disabled = row.hidden;
    }
    const all = $("[data-tick-all]", dialog);
    if (all) {
      all.checked = pages.length > below.length;
      all.indeterminate = !all.checked && pages.length > 1;
    }
    const items = $$('[name="item"]:checked:enabled', dialog).length;
    const extra = [pages.length > 1 && `${pages.length} pages`, items && `${items} shared`].filter(Boolean).join(" and ");
    const later = $('[name="when"][value="later"]', dialog).checked && $("[data-publish]", dialog).value === "publish";
    $("[data-publish]", dialog).textContent = (later ? "Schedule" : dialog.dataset.action) + (extra && `: ${pages.length > 1 ? extra : `this page and ${extra}`}`);
  };

  // ---- Lists the CMS finds the rows of ----

  let liveTimer, pathTimer, asked = 0;
  /** Shows the list that `url` gives in place of the one in `root`, a dialog or the page. */
  const live = async (root, to) => {
    const url = onSite(to);
    const turn = ++asked;
    try {
      const res = await fetch(url);
      const doc = parse(await res.text());
      if (turn !== asked) return; // A later keystroke has asked already.
      if (res.redirected) return location.assign("/admin/login");
      const list = $("[data-list]", doc);
      if (!list) return toast(errorIn(doc), true);
      const focus = document.activeElement?.id;
      $("[data-list]", root).replaceWith(list);
      start(list);
      if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
      // Going back to the list, or loading it again, shows the same rows.
      if (!root.matches("dialog")) history.replaceState(null, "", url);
      said.textContent = $("[data-status]", list)?.textContent ?? "";
    } catch { toast("No connection to the CMS. The list is as it was.", true); }
  };
  const liveRoot = (node) => node.closest("dialog") ?? $("#main");
  const liveForm = (form) => {
    const asks = new URLSearchParams([...new FormData(form)].filter(([, value]) => value));
    return live(liveRoot(form), `${form.getAttribute("action")}${asks.size ? `?${asks}` : ""}`);
  };

  // ---- Clicks and choices ----

  const addItem = (box, id, name) => {
    const remove = el("button", { type: "button", className: "icon", textContent: "×" });
    remove.dataset.removeItem = "";
    remove.setAttribute("aria-label", `Remove ${name}`);
    $(".picked", box).append(el("li", {}, el("input", { type: "hidden", name: box.dataset.items, value: id }), el("span", { textContent: name }), remove));
    touched(box);
  };

  /** Fills the suggestions of a link field on a site with too many pages to send them all. */
  const suggestPaths = async (typed) => {
    const list = $("#site-paths[data-search]");
    if (!list || !typed || /^https?:/.test(typed)) return;
    const res = await fetch(onSite(`/admin/pick?kind=path&q=${encodeURIComponent(typed)}`)).catch(() => null);
    if (res?.ok && !res.redirected) list.replaceChildren(...$$("option", parse(await res.text())));
  };

  const slugify = (text) => text.toLowerCase().replace(/['’]/g, "").replace(/æ|ä/g, "ae").replace(/ø|ö/g, "oe").replace(/å/g, "aa").replace(/ü/g, "ue")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

  // Pressing a toolbar button must not take the selection out of the text.
  document.addEventListener("mousedown", (event) => { if (event.target.closest(".rich-tools button")) event.preventDefault(); });

  document.addEventListener("click", async (event) => {
    const hit = (selector) => event.target.closest(selector);
    let t;
    if (hit("[data-grip]")) return event.preventDefault();
    if ((t = hit("[data-tab]"))) return showTab(t.dataset.tab);
    if ((t = hit("[data-open]"))) {
      await settle();
      const dialog = document.getElementById(t.dataset.open);
      if (!stuck && !dialog.open && await offerTogether(dialog)) dialog.showModal();
      return;
    }
    if ((t = hit("a[data-live]")) && !event.ctrlKey && !event.metaKey && !event.shiftKey) { event.preventDefault(); return live(liveRoot(t), t.getAttribute("href")); }
    if ((t = hit("[data-close]"))) return t.closest("dialog").close();
    if ((t = hit("[data-go]"))) { t.closest("dialog")?.close(); return goTo(t.dataset.go, t.dataset.goField); }
    if ((t = hit("[data-cmd]"))) return richEdit($(".rich-body", t.closest(".rich")), t.dataset.cmd);
    if ((t = hit("[data-link]"))) return chooseLink($(".rich-body", t.closest(".rich")));
    if ((t = hit("[data-table]"))) return sitegoreTables.insert($(".rich-body", t.closest(".rich")));
    if ((t = hit("[data-table-act]"))) return sitegoreTables.act($(".rich-body", t.closest(".rich")), t.dataset.tableAct);
    if ((t = hit("[data-insert-icon]"))) return chooseIcon($(".rich-body", t.closest(".rich")));
    if ((t = hit("[data-choose-icon]"))) return chooseIconPicture(t.closest("[data-icon-row]"));
    if ((t = hit("[data-find-choice]"))) {
      const select = $("select", t.parentElement);
      const found = await findChoice(t.dataset.findChoice);
      if (!found) return;
      const option = [...select.options].find((o) => o.value === found.value) ?? el("option", { value: found.value, textContent: found.label });
      option.dataset.template = found.template;
      select.append(option);
      select.value = found.value;
      for (const type of ["input", "change"]) select.dispatchEvent(new Event(type, { bubbles: true }));
      return;
    }
    if ((t = hit("[data-find-item]"))) { const found = await findChoice(t.dataset.findItem); return found && addItem(t.closest("[data-items]"), found.value, found.label); }
    if ((t = hit("[data-choose-media]"))) return chooseMedia(t.closest("[data-media]"));
    if ((t = hit("[data-crop-media]"))) return cropMedia(t.closest("[data-media]"));
    if ((t = hit("[data-clear-media]"))) return setMedia(t.closest("[data-media]"), "", el("span", { className: "none", textContent: "Nothing chosen" }));
    if ((t = hit("[data-remove-item]"))) { const list = t.closest("[data-items]"); t.closest("li").remove(); return touched(list); }
    if ((t = hit("[data-width]"))) {
      for (const b of $$("[data-width]")) b.setAttribute("aria-pressed", String(b === t));
      for (const f of $$(".canvas-frame iframe")) f.style.width = t.dataset.width;
      return;
    }
    if ((t = hit("a[href]")) && (dirty || running) && !t.target && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      await settle();
      if (!dirty && !stuck) location.href = t.href;
    }
  });

  document.addEventListener("change", async (event) => {
    const { target } = event;
    const together = target.closest("[data-together]");
    if (together) {
      if (target.matches("[data-tick-all]")) for (const tick of $$('[name="below"]', together)) tick.checked = target.checked;
      return countTogether(together.closest("dialog"));
    }
    if (target.matches('#publish [name="when"]')) return countTogether(target.closest("dialog"));
    if (target.matches("[data-block]")) return richEdit($(".rich-body", target.closest(".rich")), "formatBlock", target.value);
    if (target.matches("form[data-live] select")) return liveForm(target.form);
    // The template pages below the chosen one use, until somebody picks another.
    if (target.name === "template_id") target.form.dataset.picked = "";
    if (target.matches("[data-slug-parent]") && target.form.dataset.picked === undefined) {
      const usual = $(`[name="template_id"][value="${CSS.escape(target.selectedOptions[0].dataset.template ?? "")}"]`, target.form);
      if (usual) usual.checked = true;
      return;
    }
    if (target.matches("[data-refresh]")) return submit(target.form, el("button", { name: "do", value: "refresh" }));
    if (target.matches("[data-upload]") && !target.closest("dialog")) { if (await upload(target.files)) refreshLibrary(); return; }
    if (target.matches("[data-time]")) {
      target.nextElementSibling.value = target.value ? Math.floor(new Date(target.value).getTime() / 1000) : "";
      const choice = target.closest("label")?.querySelector('input[type="radio"], input[type="checkbox"]');
      if (choice && target.value) choice.checked = true;
      if (target.closest("#publish")) countTogether(target.closest("dialog"));
      return;
    }
    if (target.matches("[data-add-item]") && target.value) {
      addItem(target.closest("[data-items]"), target.value, target.selectedOptions[0].textContent);
      target.value = "";
    }
  });

  // ---- Once per page ----

  const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  // Made once: a list of thousands of pages formats two dates for each.
  const short = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };
  const thisYear = new Intl.DateTimeFormat("en-GB", short), anyYear = new Intl.DateTimeFormat("en-GB", { ...short, year: "numeric" });
  const inFull = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "short" });
  const timeText = (date) => {
    const minutes = (date - Date.now()) / 60000;
    const far = Math.abs(minutes);
    if (far < 1) return "just now";
    if (far < 60) return relative.format(Math.round(minutes), "minute");
    if (far < 60 * 12) return relative.format(Math.round(minutes / 60), "hour");
    return (date.getFullYear() === new Date().getFullYear() ? thisYear : anyYear).format(date);
  };

  /** Follows work that goes on without this page, such as bringing a site over. */
  let following;
  const follow = () => {
    clearTimeout(following);
    if (!$("[data-working]")) return;
    following = setTimeout(async () => {
      try {
        const res = await fetch(location.href);
        const doc = parse(await res.text());
        if (res.ok && $("[data-working]") && $("#main", doc)) return swap(doc, location.href);
      } catch { /* The next round tries again. */ }
      follow();
    }, 1500);
  };

  const start = (root) => {
    follow();
    for (const time of $$("time[datetime]", root)) {
      const date = new Date(time.getAttribute("datetime"));
      time.textContent = timeText(date);
      time.title = inFull.format(date);
    }
    for (const control of $$("[data-limit]", root)) showCount(control);
    for (const body of $$(".rich-body", root)) sitegoreTables.repair(body);
    for (const input of $$("[data-time]", root)) {
      const seconds = Number(input.nextElementSibling.value);
      if (seconds) input.value = new Date(seconds * 1000 - new Date(seconds * 1000).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }
  };

  document.execCommand("defaultParagraphSeparator", false, "p");
  start(document);
  const note = $("#main .toast");
  if (note) { note.remove(); toast(note.textContent); history.replaceState(null, "", location.pathname + location.hash); }
  if (location.hash.startsWith("#c-")) { const card = document.getElementById(location.hash.slice(1)); if (card) reveal(card); }
})();
