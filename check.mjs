import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const pkg = JSON.parse(await readFile("package.json", "utf8"));
assert.equal(pkg.piWeb.plugins[0].id, "pi-fabric");
assert.equal(pkg.piWeb.plugins[0].module, "pi-web-plugin.js");
await import("./pi-web-plugin.js");
console.log("pi-fabric plugin contract OK");
