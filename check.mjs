import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import plugin from "./pi-web-plugin.js";
import { runSessionCommand, selectedSessionId, sessionApiPrefix } from "./pi-web-private-api.js";
import { bridgeFileForSession } from "./extension.js";

const pkg = JSON.parse(await readFile(new URL("./package.json", import.meta.url), "utf8"));

const tag = (strings, ...values) => ({ strings, values });

test("package exposes one wrapper extension and one machine-specific web plugin", () => {
  assert.deepEqual(pkg.pi.extensions, ["./extension.js"]);
  assert.equal(pkg.dependencies["pi-fabric"], "0.44.6");
  assert.deepEqual(pkg.piWeb.plugins, [{ id: "pi-fabric", module: "pi-web-plugin.js", machineSpecific: true }]);
});

test("browser plugin contributes the dashboard and real command actions", () => {
  const result = plugin.activate({ apiVersion: 1, pluginId: "pi-fabric", html: tag, svg: tag });
  assert.equal(plugin.apiVersion, 1);
  assert.equal(result.contributions.workspacePanels[0].id, "dashboard");
  assert.deepEqual(result.contributions.actions.map((action) => action.id), ["open", "reload", "prewalk"]);
});

test("private command adapter scopes local and remote requests", async () => {
  const calls = [];
  const context = {
    machine: { id: "remote box" },
    workspace: { path: "/work/repo" },
    state: { selectedSession: { id: "session/1" } },
  };
  assert.equal(selectedSessionId(context), "session/1");
  const result = await runSessionCommand(context, "/fabric status", async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ type: "done", message: "ok" }) };
  });
  assert.equal(result.message, "ok");
  assert.equal(calls[0].url, "/api/machines/remote%20box/sessions/session%2F1/commands/run");
  assert.deepEqual(JSON.parse(calls[0].options.body), { cwd: "/work/repo", text: "/fabric status" });
  assert.equal(sessionApiPrefix("local", "https://example.test/ai/"), "/ai/api");
});

test("wrapper patched its own Fabric controller before use", async () => {
  const fabricEntry = import.meta.resolve("pi-fabric");
  const { FabricUiController } = await import(new URL("./ui/controller.js", fabricEntry));
  assert.equal(FabricUiController.prototype.start.name, "patchedFabricStart");
  assert.equal(FabricUiController.prototype.stop.name, "patchedFabricStop");
});

test("bridge filenames cannot escape the workspace bridge directory", () => {
  assert.equal(bridgeFileForSession("../../session/a"), ".._.._session_a.json");
  assert.doesNotMatch(bridgeFileForSession("../../session/a"), /\//);
});
