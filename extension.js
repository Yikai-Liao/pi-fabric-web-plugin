import fs from "node:fs";
import path from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

const fabricEntry = import.meta.resolve("pi-fabric");
const fromFabric = (relative) => import(new URL(relative, fabricEntry));
const [fabricModule, controllerModule, snapshotModule, transcriptModule, configModule] = await Promise.all([
  import("pi-fabric"),
  fromFabric("./ui/controller.js"),
  fromFabric("./ui/snapshot.js"),
  fromFabric("./ui/transcript-reader.js"),
  fromFabric("./config.js"),
]);

const { default: originalFabric } = fabricModule;
const { FabricUiController } = controllerModule;
const { createDashboardSnapshot } = snapshotModule;
const { AgentTranscriptReader } = transcriptModule;
const { loadFabricConfigForScope, saveFabricConfig } = configModule;
const BRIDGE_DIR = path.join(".pi", "fabric", "web");
const bridges = new WeakMap();
const installedApis = new WeakSet();

export const bridgeFileForSession = (sessionId) => `${String(sessionId).replace(/[^a-zA-Z0-9._-]/g, "_")}.json`;

function atomicJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, (_key, item) => typeof item === "bigint" ? String(item) : item)}\n`, { mode: 0o600 });
  fs.renameSync(temporary, file);
}

function transcriptSource(snapshot, kind, id) {
  if (kind === "agent") {
    const agent = snapshot.agents.find((item) => item.id === id);
    return agent && { id: agent.id, status: agent.status, ...(agent.logFile ? { logFile: agent.logFile } : {}) };
  }
  const actor = snapshot.actors.find((item) => item.id === id);
  if (!actor) return undefined;
  if (actor.worker?.logFile && ["pending", "queued", "running", "working", "active"].includes(actor.worker.status)) {
    return { id: `${actor.id}:${actor.worker.id}`, status: actor.worker.status, logFile: actor.worker.logFile };
  }
  const retained = actor.lastRunId && actor.logDir ? path.join(actor.logDir, actor.lastRunId, "events.jsonl") : undefined;
  return { id: actor.id, status: actor.status, ...(retained ? { logFile: retained } : actor.sessionFile ? { logFile: actor.sessionFile } : {}) };
}

class FabricWebBridge {
  constructor(state, context) {
    this.state = state;
    this.context = context;
    this.sessionId = context.sessionManager.getSessionId();
    this.root = path.join(context.cwd, BRIDGE_DIR);
    this.snapshotFile = path.join(this.root, bridgeFileForSession(this.sessionId));
    this.requestFile = path.join(this.root, `${bridgeFileForSession(this.sessionId)}.request`);
    this.events = [];
    this.meshOffset = 0;
    this.reader = new AgentTranscriptReader();
    this.lastRequestId = undefined;
    this.response = undefined;
    this.running = false;
    this.closed = false;
    this.lastTickAt = 0;
    this.lastErrorAt = 0;
    this.scheduledTick = undefined;
    this.unsubscribers = [];
  }

  start() {
    if (this.state.config.mesh.enabled) {
      this.events = this.state.mesh.read({ limit: this.state.config.ui.eventHistory });
      this.meshOffset = this.state.mesh.latestOffset();
    }
    this.unsubscribers = [
      this.state.activity.subscribe(() => this.scheduleTick()),
      this.state.actors.subscribe(() => this.scheduleTick()),
      this.state.agents.subscribeUi(() => this.scheduleTick()),
    ];
    void this.tick();
    this.timer = setInterval(() => void this.tick(), Math.max(1_000, this.state.config.ui.refreshMs));
    this.timer.unref?.();
  }

  close() {
    this.closed = true;
    clearInterval(this.timer);
    clearTimeout(this.scheduledTick);
    this.scheduledTick = undefined;
    for (const unsubscribe of this.unsubscribers) unsubscribe?.();
    this.unsubscribers = [];
    this.reader.clear();
    try { fs.rmSync(this.snapshotFile, { force: true }); } catch { /* best effort */ }
    try { fs.rmSync(this.requestFile, { force: true }); } catch { /* best effort */ }
  }

  pollMesh() {
    if (!this.state.config.mesh.enabled) return;
    const result = this.state.mesh.tail(this.meshOffset, this.state.config.ui.eventHistory);
    this.meshOffset = result.nextOffset;
    this.events.push(...result.events);
    const limit = this.state.config.ui.eventHistory;
    if (this.events.length > limit) this.events.splice(0, this.events.length - limit);
  }

  configOptions(scope) {
    return {
      cwd: this.context.cwd,
      agentDir: getAgentDir(),
      projectTrusted: this.context.isProjectTrusted(),
      scope,
    };
  }

  async handleRequest(request, snapshot) {
    if (!request || typeof request !== "object" || typeof request.id !== "string" || request.id === this.lastRequestId) return;
    this.lastRequestId = request.id;
    try {
      let data;
      if (request.type === "message") {
        if (typeof request.targetId !== "string" || typeof request.message !== "string" || !request.message.trim()) throw new Error("Target and message are required.");
        const delivery = request.delivery === "steer" ? "steer" : "followUp";
        data = await this.state.queueUserMessage(request.targetId, request.message.trim(), delivery);
      } else if (request.type === "stop") {
        if (typeof request.targetId !== "string") throw new Error("Target is required.");
        data = await this.state.stopParticipant(request.targetId);
      } else if (request.type === "transcript") {
        const source = transcriptSource(snapshot, request.kind, request.targetId);
        if (!source) throw new Error("Participant transcript is unavailable.");
        if (request.page === "older") this.reader.loadOlder(source);
        if (request.page === "newer") this.reader.loadNewer(source);
        if (request.page === "latest") this.reader.loadLatest(source);
        data = this.reader.read(source, request.page !== "older" && request.page !== "newer");
      } else if (request.type === "save-settings") {
        const scope = request.scope === "global" ? "global" : "project";
        if (!request.config || typeof request.config !== "object" || Array.isArray(request.config)) throw new Error("Fabric settings must be a JSON object.");
        const partial = structuredClone(request.config);
        delete partial.configVersion;
        data = saveFabricConfig(this.configOptions(scope), partial);
        this.state.reloadConfig(this.context);
      } else {
        throw new Error(`Unknown Fabric Web request: ${String(request.type)}`);
      }
      this.response = { id: request.id, ok: true, data, completedAt: Date.now() };
    } catch (error) {
      this.response = { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error), completedAt: Date.now() };
    }
  }

  readRequest() {
    try { return JSON.parse(fs.readFileSync(this.requestFile, "utf8")); } catch { return undefined; }
  }

  scheduleTick() {
    if (this.closed || this.scheduledTick) return;
    const delay = Math.max(0, 500 - (Date.now() - this.lastTickAt));
    this.scheduledTick = setTimeout(() => {
      this.scheduledTick = undefined;
      void this.tick();
    }, delay);
    this.scheduledTick.unref?.();
  }

  async tick() {
    if (this.closed || this.running || !this.state.initialized) return;
    this.running = true;
    this.lastTickAt = Date.now();
    try {
      this.pollMesh();
      let snapshot = createDashboardSnapshot(this.state, this.events, this.context, this.state.activity.runs());
      await this.handleRequest(this.readRequest(), snapshot);
      if (this.closed || !this.state.initialized) return;
      snapshot = createDashboardSnapshot(this.state, this.events, this.context, this.state.activity.runs());
      const trusted = this.context.isProjectTrusted();
      atomicJson(this.snapshotFile, {
        bridgeVersion: 1,
        fabricVersion: "0.44.6",
        sessionId: this.sessionId,
        cwd: this.context.cwd,
        generatedAt: Date.now(),
        projectTrusted: trusted,
        prewalk: this.state.prewalk.status(),
        settings: {
          effective: structuredClone(this.state.config),
          global: loadFabricConfigForScope(this.configOptions("global"), "global"),
          project: trusted ? loadFabricConfigForScope(this.configOptions("project"), "project") : undefined,
        },
        snapshot,
        response: this.response,
      });
    } catch (error) {
      const now = Date.now();
      if (!this.closed && now - this.lastErrorAt >= 10_000) {
        this.lastErrorAt = now;
        console.warn("[pi-fabric-web] Snapshot bridge failed", error);
      }
    } finally {
      this.running = false;
    }
  }
}

const originalStart = FabricUiController.prototype.start;
const originalStop = FabricUiController.prototype.stop;
FabricUiController.prototype.start = function patchedFabricStart(context) {
  originalStart.call(this, context);
  const bridge = new FabricWebBridge(this.state, context);
  bridges.set(this, bridge);
  bridge.start();
};
FabricUiController.prototype.stop = function patchedFabricStop() {
  bridges.get(this)?.close();
  bridges.delete(this);
  return originalStop.call(this);
};

export default async function piFabricWeb(pi) {
  if (installedApis.has(pi)) return;
  installedApis.add(pi);
  await originalFabric(pi);
}
