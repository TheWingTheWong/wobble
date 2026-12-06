// Render the explorer in headless Chrome and save screenshots.
//   node scripts/screenshot.ts [out=assets/explorer.png] [hash] [width] [height] [query=still]
// Serves site/ on a local port, so it needs no other tools.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { extname, join, resolve } from "node:path";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [out = "assets/explorer.png", hash = "", width = "1280", height = "1500", query = "still"] = process.argv.slice(2);
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };

const root = resolve("site");
const server = createServer(async (req, res) => {
  const path = join(root, decodeURIComponent((req.url ?? "/").split("?")[0]).replace(/\/$/, "/index.html"));
  try {
    const body = await readFile(path);
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const port = (server.address() as { port: number }).port;
const url = `http://127.0.0.1:${port}/?${query}${hash ? "#" + hash : ""}`;

// Async spawn: the page is served from this process, so the event loop must keep running.
const child = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars", "--use-mock-keychain", "--password-store=basic",
  "--no-first-run", "--no-default-browser-check", `--user-data-dir=/tmp/wobble-chrome`,
  `--window-size=${width},${height}`, "--virtual-time-budget=9000", `--screenshot=${resolve(out)}`, url,
], { stdio: ["ignore", "ignore", "pipe"] });
let stderr = "";
child.stderr.on("data", (d) => (stderr += d));
const timer = setTimeout(() => child.kill(), 120_000);
const code = await new Promise<number | null>((r) => child.on("close", r));
clearTimeout(timer);
server.close();
if (code !== 0) {
  console.error(stderr.slice(-2000));
  process.exit(1);
}
console.log(`wrote ${out} from ${url}`);
