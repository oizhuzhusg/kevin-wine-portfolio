import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { extname, resolve, sep } from "node:path";
import worker from "../cloudflare-worker.js";
import { localDatabase } from "./local-db.mjs";

const assets = fileURLToPath(new URL("../static/", import.meta.url));
const directory = fileURLToPath(new URL("../.wrangler/local/", import.meta.url));
mkdirSync(directory, { recursive: true });
const db = localDatabase(resolve(directory, "portfolio.sqlite"));
const port = Number(process.env.PORT || 5188);
const origin = "http://127.0.0.1:" + port;
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css" };

function serveAsset(request) {
  const path = new URL(request.url).pathname;
  const file = resolve(assets, path === "/" ? "index.html" : "." + path);
  const type = types[extname(file)];
  if (type && file.startsWith(resolve(assets) + sep) && !/ \d+\./.test(path)) {
    try {
      return new Response(readFileSync(file), { headers: { "Content-Type": type + "; charset=utf-8" } });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return new Response("Not found", { status: 404 });
}

const env = { DB: db, ASSETS: { fetch: serveAsset }, CARTO_BASEMAP_API_KEY: process.env.CARTO_BASEMAP_API_KEY };
const server = createServer(async (req, res) => {
  try {
    if (req.headers.host !== "127.0.0.1:" + port || (req.headers.origin && req.headers.origin !== origin)) {
      res.writeHead(403).end();
      return;
    }
    const options = { method: req.method, headers: req.headers };
    if (!["GET", "HEAD"].includes(req.method)) Object.assign(options, { body: req, duplex: "half" });
    const response = await worker.fetch(new Request(origin + req.url, options), env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error.message);
    res.writeHead(500).end();
  }
});
server.listen(port, "127.0.0.1", () => console.log("Local portfolio " + origin));
server.on("close", () => db.close());
