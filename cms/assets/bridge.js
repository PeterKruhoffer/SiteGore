// Runs inside a site's preview page. It tells the CMS which component an editor clicks, and
// outlines the component the editor works on. The site only adds data-sg-component to each
// component's root element and data-sg-field to elements that show one field.
(() => {
  const cms = new URL(document.currentScript.src).origin;
  if (window.parent === window) return;
  const send = (message) => window.parent.postMessage({ sitegore: true, ...message }, cms);
  const find = (id) => document.querySelector(`[data-sg-component="${CSS.escape(id)}"]`);

  const style = document.createElement("style");
  style.textContent = `
    [data-sg-component] { cursor: pointer; }
    [data-sg-component]:hover { outline: 2px solid #c8102e66; outline-offset: -2px; }
    [data-sg-component].sg-active { outline: 2px solid #c8102e; outline-offset: -2px; }`;
  document.head.append(style);

  const activate = (id) => {
    for (const el of document.querySelectorAll(".sg-active")) el.classList.remove("sg-active");
    const el = id && find(id);
    if (el) el.classList.add("sg-active");
    return el;
  };

  document.addEventListener("click", (event) => {
    const component = event.target.closest("[data-sg-component]");
    event.preventDefault();
    if (!component) return;
    activate(component.dataset.sgComponent);
    const field = event.target.closest("[data-sg-field]");
    send({ type: "select", component: component.dataset.sgComponent, field: field?.dataset.sgField ?? "" });
  }, true);

  window.addEventListener("message", (event) => {
    if (event.origin !== cms || !event.data?.sitegore) return;
    if (event.data.type === "highlight") {
      const el = activate(event.data.component);
      if (el && event.data.scroll) el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    if (event.data.type === "scroll") window.scrollTo(0, event.data.y);
  });
  window.addEventListener("scroll", () => send({ type: "scrolled", y: window.scrollY }), { passive: true });
  send({ type: "ready" });
})();
