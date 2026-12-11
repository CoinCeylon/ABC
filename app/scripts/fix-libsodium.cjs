// Runs after `npm install`. libsodium-wrappers-sumo's ESM build imports ./libsodium-sumo.mjs, but the
// file ships in the separate libsodium-sumo package. Mesh loads it on the server (next.config.mjs keeps
// the Mesh core packages external), so copy the file next to the wrapper that imports it.
const fs = require("node:fs");
const path = require("node:path");

const nm = path.join(__dirname, "..", "node_modules");
const from = path.join(nm, "libsodium-sumo", "dist", "modules-sumo-esm", "libsodium-sumo.mjs");
const toDir = path.join(nm, "libsodium-wrappers-sumo", "dist", "modules-sumo-esm");
const to = path.join(toDir, "libsodium-sumo.mjs");

if (fs.existsSync(from) && fs.existsSync(toDir) && !fs.existsSync(to)) {
  fs.copyFileSync(from, to);
  console.log("fix-libsodium: copied libsodium-sumo.mjs next to libsodium-wrappers-sumo");
}
