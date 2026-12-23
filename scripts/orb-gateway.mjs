#!/usr/bin/env node
// Serves the CMS and the example site at one address, for Amp orbs only. Amp lets a portal be
// framed by its own address and by Amp itself, so the editor can only show the site's preview
// when both share a portal. Real deployments give each its own address and do not use this.
import http from "node:http";

const CMS = 3100;
// SITE_PORT points it at another site, such as one of the examples in js/examples.
const SITE = Number(process.env.SITE_PORT) || 3200;
const isCms = (path) => /^\/(admin|api|media|health|mcp|\.well-known)(\/|$)|^\/assets\/(admin\.css|admin\.js|bridge\.js|find\.js)$/.test(path);

http.createServer((req, res) => {
  const port = isCms(req.url.split("?")[0]) ? CMS : SITE;
  const upstream = http.request({ host: "127.0.0.1", port, method: req.method, path: req.url, headers: req.headers }, (from) => {
    // Amp's Portal tab frames this page from another site, where browsers drop SameSite=Lax cookies.
    const cookies = from.headers["set-cookie"]?.map((c) => c.replace(/; SameSite=\w+/i, "").replace(/; Secure/i, "") + "; SameSite=None; Secure; Partitioned");
    res.writeHead(from.statusCode, { ...from.headers, ...(cookies && { "set-cookie": cookies }) });
    from.pipe(res);
  });
  upstream.on("error", () => res.headersSent ? res.destroy() : res.writeHead(502, { "Content-Type": "text/plain" }).end("This part of SiteGore is not running. Run `amp orb services ensure`.\n"));
  req.pipe(upstream);
}).listen(process.env.PORT);
