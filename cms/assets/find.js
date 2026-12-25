// Search from anywhere in the admin: Ctrl+K, Cmd+K or the Find link opens a dialog over the /admin/find page's results.
{
  let dialog, asked = 0;

  const show = async (query) => {
    const turn = ++asked;
    const site = document.querySelector('meta[name="site"]');
    const answer = await fetch(`/admin/find?bare=1&q=${encodeURIComponent(query)}${site ? `&site=${site.content}` : ""}`);
    if (turn !== asked) return; // A later keystroke has asked already.
    if (answer.redirected) return location.assign("/admin/login");
    dialog.querySelector("[data-found]").innerHTML = await answer.text();
    dialog.querySelector(".found a")?.classList.add("at");
  };

  const move = (by) => {
    const links = [...dialog.querySelectorAll(".found a")];
    if (!links.length) return;
    const at = links.findIndex((link) => link.classList.contains("at"));
    links[at]?.classList.remove("at");
    const next = links[(at + by + links.length) % links.length];
    next.classList.add("at");
    next.scrollIntoView({ block: "nearest" });
  };

  const open = () => {
    if (!dialog?.isConnected) {
      dialog = document.createElement("dialog");
      dialog.className = "finder";
      dialog.setAttribute("aria-label", "Find");
      dialog.innerHTML = '<input type="search" placeholder="Find pages, shared content and files" aria-label="Find pages, shared content and files" autofocus><div data-found></div>';
      let wait;
      dialog.firstChild.addEventListener("input", (event) => {
        clearTimeout(wait);
        wait = setTimeout(show, 90, event.target.value);
      });
      dialog.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); move(event.key === "ArrowDown" ? 1 : -1); }
        if (event.key === "Enter" && event.target.matches("input")) { event.preventDefault(); dialog.querySelector(".found .at")?.click(); }
      });
      dialog.addEventListener("click", (event) => { if (event.target === dialog || event.target.closest("a")) dialog.close(); });
      document.body.append(dialog);
      show("");
    }
    if (!dialog.open) dialog.showModal();
    dialog.firstChild.select();
  };

  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k") { event.preventDefault(); open(); }
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest('a[href="/admin/find"]') && !event.ctrlKey && !event.metaKey && !event.shiftKey) { event.preventDefault(); open(); }
  });
}
