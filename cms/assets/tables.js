// Tables in rich text, for the form and for the page: the CMS serves this in front of admin.js
// and of bridge.js. `body` is the element being edited. A table sits in a box that scrolls, as the
// kits write it, and the tools change it through the browser's own editing, so Ctrl+Z undoes them.
const sitegoreTables = (() => {
  const BOX = "[data-site-table]";
  /** As many as the CMS takes. */
  const MOST_COLUMNS = 50;
  const el = (tag, ...children) => {
    const node = document.createElement(tag);
    node.append(...children);
    return node;
  };
  const line = () => el("p", el("br"));
  const elementOf = (node) => (node?.nodeType === 1 ? node : node?.parentElement);
  const isHead = (cell) => cell?.tagName === "TH";
  const headRow = (table) => [...table.rows[0].cells].every(isHead);
  const headColumn = (table) => {
    const below = [...table.rows].slice(1);
    return below.length ? below.every((row) => isHead(row.cells[0])) : isHead(table.rows[0].cells[0]) && !headRow(table);
  };
  /** `rows` of cells in a table in its box. A header cell says what it heads, for screen readers. */
  const box = (rows) => {
    const table = el("table", el("tbody", ...rows.map((cells) => el("tr", ...cells))));
    const columns = headRow(table);
    for (const th of table.querySelectorAll("th")) th.scope = columns && th.parentNode === table.rows[0] ? "col" : "row";
    const out = el("div", table);
    out.dataset.siteTable = "";
    out.setAttribute("style", "overflow-x:auto");
    return out;
  };

  /** The cell of `body` that `node`, or else the caret, is in. */
  const cellAt = (body, node = document.getSelection()?.anchorNode) => {
    const cell = elementOf(node)?.closest("td, th");
    return cell && body.contains(cell) ? cell : null;
  };
  const place = (cell) => {
    if (!cell) return;
    document.getSelection().selectAllChildren(cell);
    document.getSelection().collapseToEnd();
    cell.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  const select = (table) => {
    const range = document.createRange();
    range.selectNode(table);
    document.getSelection().removeAllRanges();
    document.getSelection().addRange(range);
  };
  const insertHtml = (html) => document.execCommand("insertHTML", false, html);
  const changed = (body) => body.dispatchEvent(new Event("input", { bubbles: true }));

  /** Where the caret was before the last change of a table. */
  let was = [0, 0];
  /** Undoing a change of a table selects all of it, and the next key would replace it: puts the caret back. */
  const undone = (body) => {
    const selection = document.getSelection();
    if (selection.isCollapsed || cellAt(body)) return;
    const table = [...body.querySelectorAll("table")].find((t) => selection.containsNode(t, true));
    const cells = table?.rows[Math.min(was[0], table.rows.length - 1)]?.cells;
    place(cells?.[Math.min(was[1], cells.length - 1)]);
  };

  /** Puts `rows` of cells in place of `table`, and the caret in the cell at `row` and `column`. */
  const swap = (body, table, rows, row, column) => {
    const at = [...body.querySelectorAll("table")].indexOf(table);
    const from = cellAt(body);
    was = [from.parentNode.rowIndex, from.cellIndex];
    const next = box(rows).firstChild;
    select(table);
    insertHtml(next.outerHTML);
    // Where the browser did it another way, the table is put in without it.
    if (table.isConnected || body.querySelectorAll("table")[at]?.rows.length !== rows.length) { if (table.isConnected) table.replaceWith(next); changed(body); }
    const cells = body.querySelectorAll("table")[at]?.rows[Math.min(row, rows.length - 1)]?.cells;
    place(cells?.[Math.min(column, cells.length - 1)]);
  };

  /** Moves the caret out of a list, quote or heading, which cannot hold a table, to a line below it. */
  const clearLine = (body) => {
    const node = document.getSelection()?.anchorNode;
    let top = node && body.contains(node) ? elementOf(node) : null;
    while (top && top !== body && top.parentNode !== body) top = top.parentNode;
    if (top && top !== body && !elementOf(node).closest("li, blockquote, h1, h2, h3, h4, h5, h6")) return;
    if (top === body && node !== body) return; // bare text, right in the body
    const fresh = line();
    if (top && top !== body) top.after(fresh); else body.append(fresh);
    document.getSelection().collapse(fresh, 0);
  };

  const cellsOf = (table) => [...table.rows].map((row) => [...row.cells].map((cell) => cell.cloneNode(true)));
  const as = (cell, head) => (isHead(cell) === head ? cell : el(head ? "th" : "td", ...cell.childNodes));

  /** What the tools offer, in order. */
  const TOOLS = [["row-above", "Row above"], ["row-below", "Row below"], ["drop-row", "Delete row"], ["column-before", "Column left"], ["column-after", "Column right"],
    ["drop-column", "Delete column"], ["head-row", "Header row"], ["head-column", "Header column"], ["drop-table", "Delete table"]];

  /** The tools for the table the caret is in, as {action, label, pressed, disabled}; null outside one. */
  const tools = (body) => {
    const cell = cellAt(body), table = cell?.closest("table");
    if (!table) return null;
    const on = { "head-row": headRow(table), "head-column": headColumn(table) };
    const full = cell.parentNode.cells.length >= MOST_COLUMNS;
    const off = {
      "row-above": on["head-row"] && cell.parentNode.rowIndex === 0,
      "column-before": full || (on["head-column"] && cell.cellIndex === 0), "column-after": full,
    };
    return TOOLS.map(([action, label]) => ({ action, label, pressed: on[action], disabled: !!off[action] }));
  };

  /** Does what a tool says to the table the caret is in. Deleting takes every row or column selected. */
  const act = (body, action) => {
    const cell = cellAt(body), table = cell?.closest("table");
    if (!table) return;
    const other = cellAt(body, document.getSelection().focusNode);
    const end = other?.closest("table") === table ? other : cell;
    const [top, bottom] = [cell.parentNode.rowIndex, end.parentNode.rowIndex].sort((a, b) => a - b);
    const [left, right] = [cell.cellIndex, end.cellIndex].sort((a, b) => a - b);
    let [row, column] = [cell.parentNode.rowIndex, cell.cellIndex];
    let [onTop, onSide] = [headRow(table), headColumn(table)];
    let rows = cellsOf(table);
    const blank = () => el("td", line());
    if (action === "row-above" || action === "row-below") {
      row = action === "row-above" ? top : bottom + 1;
      column = 0;
      rows.splice(row, 0, rows[0].map(blank));
    } else if (action === "column-before" || action === "column-after") {
      column = action === "column-before" ? left : right + 1;
      rows.forEach((cells) => cells.splice(column, 0, blank()));
    } else if (action === "drop-row") {
      rows.splice(top, bottom - top + 1);
      if (top === 0) onTop = false;
      row = top;
    } else if (action === "drop-column") {
      rows.forEach((cells) => cells.splice(left, right - left + 1));
      if (left === 0) onSide = false;
      column = left;
    } else if (action === "head-row") onTop = !onTop;
    else if (action === "head-column") onSide = !onSide;
    if (action === "drop-table" || !rows.length || !rows[0].length) return remove(body, table);
    rows = rows.map((cells, r) => cells.map((c, i) => as(c, (r === 0 && onTop) || (i === 0 && onSide))));
    swap(body, table, rows, row, column);
  };

  /** Puts an empty line in place of `table`. */
  const remove = (body, table) => {
    was = [0, 0];
    select(table);
    insertHtml(line().outerHTML);
    if (table.isConnected) { table.replaceWith(line()); changed(body); }
  };

  /** Puts a new table of three by three, with a header row, where the caret is or else at the end. */
  const insert = (body) => {
    const placed = body.contains(document.getSelection()?.anchorNode);
    body.focus();
    if (!placed) document.getSelection().collapse(body.appendChild(line()), 0);
    clearLine(body);
    const before = new Set(body.querySelectorAll(BOX));
    insertHtml(box([0, 1, 2].map((r) => [0, 1, 2].map(() => el(r ? "td" : "th", line())))).outerHTML);
    place([...body.querySelectorAll(BOX)].find((b) => !before.has(b))?.querySelector("th"));
  };

  /** Whether `html` is one table and nothing else, such as cells copied from a spreadsheet. */
  const isTable = (html) => {
    const { children } = new DOMParser().parseFromString(html, "text/html").body;
    return children.length === 1 && children[0].matches(BOX);
  };

  /** Inserts clean `html` that was pasted. Cells pasted into a table go into its cells, from the caret on. */
  const paste = (body, html) => {
    const cell = cellAt(body);
    if (cell && isTable(html)) {
      const given = cellsOf(new DOMParser().parseFromString(html, "text/html").querySelector("table"));
      const table = cell.closest("table"), rows = cellsOf(table);
      const [row, column] = [cell.parentNode.rowIndex, cell.cellIndex];
      const [onTop, onSide] = [headRow(table), headColumn(table)];
      const width = Math.max(rows[0].length, column + given[0].length);
      if (width > MOST_COLUMNS) return false;
      while (rows.length < row + given.length) rows.push([]);
      for (const cells of rows) while (cells.length < width) cells.push(el("td", line()));
      given.forEach((cells, r) => cells.forEach((c, i) => rows[row + r][column + i].replaceChildren(...c.childNodes)));
      swap(body, table, rows.map((cells, r) => cells.map((c, i) => as(c, (r === 0 && onTop) || (i === 0 && onSide)))), row + given.length - 1, column + given[0].length - 1);
      return true;
    }
    if (html.includes("data-site-table")) clearLine(body);
    insertHtml(html);
    return true;
  };

  /** Moves the caret to the next cell, or the one before. False at either end, so that Tab leaves the text. */
  const step = (body, back) => {
    const cell = cellAt(body);
    const cells = cell ? [...cell.closest("table").querySelectorAll("td, th")] : [];
    const next = cells[cells.indexOf(cell) + (back ? -1 : 1)];
    place(next);
    return !!next;
  };

  /** Mends what editing leaves behind: gives every row as many cells, every empty cell a line to type
   *  on, and the text a line before and after each table. */
  const repair = (body) => {
    const boxes = [...body.querySelectorAll(BOX)];
    if (!boxes.length) return;
    const { anchorNode, anchorOffset, focusNode, focusOffset } = document.getSelection();
    for (const b of boxes) {
      const table = [...b.children].find((node) => node.tagName === "TABLE" && node.rows.length);
      if (!table) continue; // what is left where one was deleted
      b.removeAttribute("tabindex");
      const width = Math.max(...[...table.rows].map((row) => row.cells.length));
      for (const row of table.rows) while (row.cells.length < width) row.append(el("td"));
      for (const cell of table.querySelectorAll("td, th")) {
        for (const h of cell.querySelectorAll("h1, h2, h3, h4, h5, h6")) h.replaceWith(el("p", ...h.childNodes));
        for (const quote of cell.querySelectorAll("blockquote")) quote.replaceWith(...quote.childNodes);
        if (!cell.textContent && !cell.querySelector("br, img")) cell.replaceChildren(line());
        for (const p of cell.querySelectorAll("p:empty")) p.append(el("br"));
      }
      if (!b.previousElementSibling) b.before(line());
      if (!b.nextElementSibling || b.nextElementSibling.matches(BOX)) b.after(line());
    }
    const now = document.getSelection();
    if (anchorNode && body.contains(anchorNode) && body.contains(focusNode) && (now.anchorNode !== anchorNode || now.anchorOffset !== anchorOffset)) {
      now.setBaseAndExtent(anchorNode, Math.min(anchorOffset, anchorNode.length ?? anchorNode.childNodes.length), focusNode, Math.min(focusOffset, focusNode.length ?? focusNode.childNodes.length));
    }
  };

  /** Takes away the lines that [[repair]] added and nobody typed on. */
  const release = (body) => {
    for (const b of body.querySelectorAll(BOX)) {
      b.tabIndex = 0;
      for (const p of [b.previousElementSibling, b.nextElementSibling]) if (p?.tagName === "P" && !p.textContent && !p.querySelector("img")) p.remove();
    }
  };

  return { MOST_COLUMNS, box, cellAt, tools, act, insert, isTable, paste, step, undone, repair, release };
})();
