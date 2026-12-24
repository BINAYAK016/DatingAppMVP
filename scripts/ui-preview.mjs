import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../apps/mobile/dist",
);
const api = new URL(process.env.SANGAI_PREVIEW_API || "http://127.0.0.1:4100");
// Test previews may use a separate local fixture API; never proxy an external host.
const dockerHost =
  process.env.SANGAI_PREVIEW_DOCKER === "true" &&
  api.hostname === "host.docker.internal";
if (
  api.protocol !== "http:" ||
  (!["127.0.0.1", "localhost", "[::1]"].includes(api.hostname) &&
    !dockerHost)
)
  throw new Error("SANGAI_PREVIEW_API must be a loopback HTTP address.");
const previewPort = Number(process.env.SANGAI_PREVIEW_PORT || 8081);
if (!Number.isInteger(previewPort) || previewPort < 1024 || previewPort > 65535)
  throw new Error("Choose a preview port between 1024 and 65535.");
const mime = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".json": "application/json",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".css": "text/css",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};
const preview = http
  .createServer((req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    if (/^\/(admin(?:\.js)?(?:\/|$)|v1\/admin(?:\/|$))/i.test(pathname)) {
      res.writeHead(404, { "Cache-Control": "no-store" });
      return res.end("Not found.");
    }
    if (
      /^\/v1(?:\/|$)/i.test(pathname) ||
      ["/health", "/ready", "/policies"].includes(pathname)
    ) {
      const upstream = http.request(
        new URL(req.url, api),
        {
          method: req.method,
          headers: { ...req.headers, host: api.host },
        },
        (response) => {
          res.writeHead(response.statusCode || 502, {
            ...response.headers,
            "cache-control": "no-store",
          });
          response.pipe(res);
        },
      );
      upstream.on("error", () => {
        if (!res.headersSent)
          res.writeHead(503, {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          });
        res.end(
          JSON.stringify({
            message:
              "Local API unavailable. Start docker compose and try again.",
          }),
        );
      });
      req.on("aborted", () => upstream.destroy());
      res.on("close", () => {
        if (!res.writableFinished) upstream.destroy();
      });
      req.pipe(upstream);
      return;
    }
    let file;
    try {
      file = path.resolve(
        root,
        "." + decodeURIComponent(new URL(req.url, "http://localhost").pathname),
      );
    } catch {
      res.writeHead(400);
      return res.end();
    }
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403);
      return res.end();
    }
    if (
      (!fs.existsSync(file) || !fs.statSync(file).isFile()) &&
      /\.(js|css|png|jpe?g|webp|svg|ttf|woff2|ico|json)$/.test(pathname)
    ) {
      res.writeHead(404);
      return res.end("Asset not found.");
    }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile())
      file = path.join(root, "index.html");
    res.setHeader(
      "Content-Type",
      mime[path.extname(file)] || "application/octet-stream",
    );
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    fs.createReadStream(file)
      .on("error", () => {
        if (!res.headersSent) res.statusCode = 503;
        res.end("Preview unavailable.");
      })
      .pipe(res);
  })
  .listen(
    previewPort,
    process.env.SANGAI_PREVIEW_DOCKER === "true" ? "0.0.0.0" : "127.0.0.1",
    () =>
    process.stdout.write(
      `Sangai UI preview: http://localhost:${previewPort}\n`,
    ),
  );

// Forward only the fixed live endpoint. Never forward cookies, bearer tokens,
// arbitrary hosts or subprotocols to a WebSocket upstream.
preview.on("upgrade", (req, client, head) => {
  if (
    req.url !== "/v1/live" ||
    req.headers.upgrade?.toLowerCase() !== "websocket"
  )
    return client.destroy();
  const upstream = http.request(new URL("/v1/live", api), {
    headers: {
      Connection: "Upgrade",
      Upgrade: "websocket",
      "Sec-WebSocket-Key": req.headers["sec-websocket-key"] || "",
      "Sec-WebSocket-Version": "13",
    },
  });
  upstream.on("error", () => client.destroy());
  upstream.on("response", (response) => {
    response.resume();
    client.destroy();
  });
  upstream.on("upgrade", (response, remote, rest) => {
    client.write(
      "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: " +
        response.headers["sec-websocket-accept"] +
        "\r\n\r\n",
    );
    if (head.length) remote.write(head);
    if (rest.length) client.write(rest);
    for (const [from, to] of [
      [client, remote],
      [remote, client],
    ]) {
      from.on("error", () => to.destroy());
      from.on("close", () => to.destroy());
      from.pipe(to);
    }
  });
  client.on("error", () => upstream.destroy());
  upstream.end();
});
