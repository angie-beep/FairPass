const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const root = path.join(__dirname, "..");
const frontend = path.join(root, "frontend");
const files = new Map([
  ["/src/assets/fairpass-logo.svg", ["frontend/src/assets/fairpass-logo.svg", "image/svg+xml"]],
  ["/src/assets/concert.jpg", ["frontend/src/assets/concert.jpg", "image/jpeg"]],
  ["/", ["frontend/index.html", "text/html"]],
  ["/vendor/ethers.js", ["node_modules/ethers/dist/ethers.min.js", "text/javascript"]],
  ["/deployment.json", ["deployments/localhost.json", "application/json"]],
  ["/abi.json", ["artifacts/contracts/FairPass.sol/FairPass.json", "application/json"]],
]);

function resolveAsset(url) {
  if (files.has(url)) return files.get(url);
  if (/^\/src\/assets\/\d+\.jpg$/.test(url)) return ["frontend" + url, "image/jpeg"];
  if (!/^\/src\/(?:[\w-]+\/)*[\w-]+\.(?:js|css)$/.test(url)) return null;
  return [path.relative(root, path.join(frontend, url.slice(1))), url.endsWith(".css") ? "text/css" : "text/javascript"];
}

http.createServer((request, response) => {
  const asset = resolveAsset(request.url.split("?")[0]);
  if (!asset || request.method !== "GET") return response.writeHead(404).end();
  fs.readFile(path.join(root, asset[0]), (error, content) => {
    if (error) return response.writeHead(error.code === "ENOENT" ? 404 : 500).end();
    if (request.url === "/abi.json") content = JSON.stringify(JSON.parse(content).abi);
    response.writeHead(200, { "Content-Type": asset[1], "Cache-Control": "no-store" }).end(content);
  });
}).listen(5173, "127.0.0.1", () => console.log("FairPass at http://127.0.0.1:5173"));
