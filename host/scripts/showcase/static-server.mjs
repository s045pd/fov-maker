// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// A small static server for public/: what the skill's scripts open scenes
// with (lookdev, the line sketch, the checks), and what `npx fov-maker serve`
// walks them in. It serves files below public/ only.
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { SHOWCASE_HEADER_RULES } from "../../lib/showcase-policy.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

// A rule ending in * covers everything under it; any other names one page.
const covers = (pattern, route) => (pattern.endsWith("*") ? route.startsWith(pattern.slice(0, -1)) : route === pattern || route === `${pattern}index.html`);
function headersFor(route) {
  const headers = { "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" };
  for (const [pattern, values] of SHOWCASE_HEADER_RULES) if (covers(pattern, route)) Object.assign(headers, values);
  return headers;
}

/** Serve root on 127.0.0.1 (port 0: any free one). Resolves to { origin, close }. */
export function startStaticServer(root = path.resolve("public"), port = 0) {
  const server = createServer((request, response) => {
    // an address that cannot be read (a cut-off %-escape) is refused, not thrown
    let route;
    try {
      route = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    } catch {
      response.writeHead(400, { "Content-Type": "text/plain" });
      response.end("Bad request");
      return;
    }
    if (route.endsWith("/")) route += "index.html";
    const file = path.join(root, route);
    if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, { ...headersFor(route), "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Content-Length": statSync(file).size });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const { port: p } = server.address();
      resolve({ origin: `http://127.0.0.1:${p}`, close: () => new Promise((done) => server.close(done)) });
    });
  });
}
