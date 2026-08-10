import { runSessionCommand, selectedSessionId } from "./pi-web-private-api.js";

const TAG = "pi-fabric-web-dashboard";
const HTMLElementBase = globalThis.HTMLElement ?? class {};
const BRIDGE_DIR = ".pi/fabric/web";
const cache = new Map();
const commands = [
  "status", "dashboard", "settings", "prewalk", "reload", "providers", "captured", "agents", "actors",
  "messages", "clear-messages", "events", "log", "export-log", "attach", "stop", "remove", "global", "import", "export", "kill",
];
const activeStatuses = new Set(["pending", "queued", "running", "working", "active"]);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const safeJson = (value) => JSON.stringify(value, null, 2) ?? "null";
const shortId = (value) => String(value ?? "").slice(0, 8);
const bridgeFileForSession = (sessionId) => `${String(sessionId).replace(/[^a-zA-Z0-9._-]/g, "_")}.json`;
const cacheKey = (context) => `${context.machine.id}:${context.workspace.id}:${selectedSessionId(context) ?? "latest"}`;
const elapsed = (timestamp, now = Date.now()) => {
  if (!timestamp) return "—";
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  return seconds < 60 ? `${seconds}s` : seconds < 3600 ? `${Math.round(seconds / 60)}m` : `${(seconds / 3600).toFixed(1)}h`;
};
const statusClass = (status) => activeStatuses.has(status) ? "active" : status === "failed" || status === "error" ? "error" : status === "completed" ? "success" : "idle";

async function readBridge(context) {
  const sessionId = selectedSessionId(context);
  if (sessionId) {
    try { return JSON.parse((await context.files.readFile(`${BRIDGE_DIR}/${bridgeFileForSession(sessionId)}`)).content); } catch { /* fallback below */ }
  }
  let listing;
  try {
    listing = await context.files.listFiles(BRIDGE_DIR);
  } catch {
    throw new Error("Fabric companion extension is not loaded in this session yet.");
  }
  const candidates = listing.entries
    .filter((entry) => entry.type === "file" && entry.name.endsWith(".json"))
    .sort((a, b) => String(b.modifiedAt ?? "").localeCompare(String(a.modifiedAt ?? "")))
    .slice(0, 12);
  let latest;
  for (const entry of candidates) {
    try {
      const value = JSON.parse((await context.files.readFile(entry.path)).content);
      if (value.cwd !== context.workspace.path) continue;
      if (!latest || value.generatedAt > latest.generatedAt) latest = value;
    } catch { /* stale/partial bridge files are ignored */ }
  }
  if (!latest) throw new Error("No Fabric Web bridge snapshot for this workspace session.");
  return latest;
}

const styles = `
:host{display:block;color:var(--pi-text,#d6deeb);font:13px/1.45 ui-sans-serif,system-ui,sans-serif;min-height:100%}*{box-sizing:border-box}button,input,select,textarea{font:inherit;color:inherit}button{cursor:pointer}.shell{padding:12px;min-height:100%;background:radial-gradient(circle at 85% 0,rgba(124,92,255,.14),transparent 34%)}.hero{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border:1px solid var(--pi-border,#29344a);border-radius:14px;background:linear-gradient(135deg,rgba(21,29,48,.96),rgba(12,18,31,.96));box-shadow:0 14px 35px rgba(0,0,0,.18)}.brand{display:flex;align-items:center;gap:11px}.mark{display:grid;place-items:center;width:36px;height:36px;border-radius:11px;background:linear-gradient(135deg,#8b5cf6,#22d3ee);color:white;font-weight:900;font-size:18px}.brand strong{display:block;font-size:15px}.muted{color:var(--pi-muted,#8c9ab5)}.live{display:flex;align-items:center;gap:7px}.dot{width:8px;height:8px;border-radius:50%;background:#64748b}.dot.live{background:#34d399;box-shadow:0 0 0 4px rgba(52,211,153,.12)}.tabs{display:flex;gap:5px;margin:12px 0;padding:5px;border:1px solid var(--pi-border,#29344a);border-radius:11px;background:rgba(11,17,29,.75);overflow:auto}.tabs button{padding:7px 12px;border:0;border-radius:8px;background:transparent;color:var(--pi-muted,#8c9ab5);font-weight:650}.tabs button.selected{background:rgba(124,92,255,.2);color:#ddd6fe}.notice{margin:10px 0;padding:9px 12px;border-radius:9px;border:1px solid rgba(56,189,248,.35);background:rgba(56,189,248,.08)}.notice.error{border-color:rgba(248,113,113,.45);background:rgba(248,113,113,.09);color:#fecaca}.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:10px}.metric,.card,.pane{border:1px solid var(--pi-border,#29344a);background:rgba(15,23,39,.82);border-radius:11px}.metric{padding:11px}.metric b{display:block;font-size:18px}.grid{display:grid;grid-template-columns:minmax(180px,.75fr) minmax(280px,1.4fr);gap:10px}.pane{padding:11px;min-width:0}.pane h3{font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:var(--pi-muted,#8c9ab5);margin:0 0 9px}.list{display:grid;gap:6px}.row{width:100%;text-align:left;padding:9px;border:1px solid transparent;border-radius:9px;background:rgba(255,255,255,.025)}button.row:hover,button.row.selected{border-color:rgba(139,92,246,.65);background:rgba(139,92,246,.1)}.rowhead{display:flex;align-items:center;justify-content:space-between;gap:8px}.pill{display:inline-flex;align-items:center;padding:2px 7px;border-radius:999px;font-size:11px;background:rgba(148,163,184,.12);color:#aebbd0}.pill.active{background:rgba(34,211,238,.13);color:#67e8f9}.pill.success{background:rgba(52,211,153,.13);color:#6ee7b7}.pill.error{background:rgba(248,113,113,.13);color:#fca5a5}.phases{display:flex;gap:5px;flex-wrap:wrap;margin:8px 0}.call{padding-left:11px;border-left:2px solid #334155}.roster{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;margin-top:10px}.entity{padding:11px}.entity button.link{border:0;background:none;padding:0;color:#c4b5fd;font-weight:700;text-align:left}.topology{display:grid;gap:12px}.trunk{padding:12px;border-left:2px solid rgba(139,92,246,.55);margin-left:14px}.branch-title{font-weight:750;margin:0 0 8px}.nodes{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px}.node{position:relative;padding:10px}.node:before{content:"";position:absolute;left:-14px;top:19px;width:13px;border-top:1px solid #475569}.details{margin-top:10px}.details pre,.console-output{max-height:360px;overflow:auto;white-space:pre-wrap;word-break:break-word;padding:11px;border-radius:9px;background:#090e19;color:#cbd5e1;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}.controls{display:grid;grid-template-columns:1fr auto auto;gap:7px;margin-top:9px}.controls input,.controls select,.console input,textarea{width:100%;border:1px solid var(--pi-border,#334155);border-radius:8px;background:#0b1220;padding:8px;outline:none}.controls input:focus,.console input:focus,textarea:focus{border-color:#8b5cf6}.primary,.secondary,.danger{border-radius:8px;padding:7px 10px;font-weight:700}.primary{border:1px solid #7c3aed;background:#6d28d9;color:white}.secondary{border:1px solid #3b4b65;background:#162033}.danger{border:1px solid #ef4444;background:rgba(239,68,68,.11);color:#fca5a5}.prewalk{display:grid;grid-template-columns:auto 1fr auto auto;gap:7px;align-items:center;margin-bottom:10px}.prewalk input{border:1px solid var(--pi-border,#334155);border-radius:8px;background:#0b1220;padding:8px}.command-grid{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.command-grid button{border:1px solid #334155;border-radius:8px;background:#111b2d;padding:6px 9px}.console{display:grid;grid-template-columns:1fr auto;gap:7px}.settings-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.editor-card{padding:11px}.editor-card textarea{min-height:430px;resize:vertical;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}.editor-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}.transcript{display:grid;gap:7px}.entry{padding:9px;border-left:3px solid #475569;background:rgba(255,255,255,.025);border-radius:6px}.entry.assistant{border-color:#8b5cf6}.entry.tool{border-color:#22d3ee}.entry.error{border-color:#ef4444}.empty{padding:28px;text-align:center;color:var(--pi-muted,#8c9ab5)}@media(max-width:700px){.metrics{grid-template-columns:1fr 1fr}.grid,.settings-grid{grid-template-columns:1fr}.prewalk{grid-template-columns:1fr}.controls{grid-template-columns:1fr}.hero{align-items:flex-start}.editor-card textarea{min-height:300px}}
`;

class FabricDashboard extends HTMLElementBase {
  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.tab = "activity";
    this.selectedRun = undefined;
    this.selectedEntity = undefined;
    this.transcript = undefined;
    this.notice = undefined;
  }

  set context(value) {
    const changed = this.contextValue?.workspace?.id !== value?.workspace?.id || selectedSessionId(this.contextValue) !== selectedSessionId(value);
    this.contextValue = value;
    if (changed) {
      this.envelope = undefined;
      this.globalDraft = undefined;
      this.projectDraft = undefined;
      this.transcript = undefined;
      void this.refresh();
    }
  }

  connectedCallback() {
    this.render();
    this.poll = setInterval(() => void this.refresh(), 750);
    void this.refresh();
  }

  disconnectedCallback() { clearInterval(this.poll); }

  async refresh() {
    if (!this.contextValue || this.loading) return;
    this.loading = true;
    try {
      const next = await readBridge(this.contextValue);
      const previous = this.envelope;
      this.envelope = next;
      cache.set(cacheKey(this.contextValue), next);
      const activeCount = (value) => value ? [...value.snapshot.agents, ...value.snapshot.actors].filter((item) => activeStatuses.has(item.status)).length : 0;
      if (activeCount(previous) !== activeCount(next)) this.contextValue.host.requestRender();
      if (this.globalDraft === undefined) this.globalDraft = safeJson(next.settings.global);
      if (this.projectDraft === undefined && next.settings.project) this.projectDraft = safeJson(next.settings.project);
      if (this.pendingId && next.response?.id === this.pendingId) {
        this.notice = next.response.ok ? "Fabric operation completed." : next.response.error;
        this.noticeError = !next.response.ok;
        if (next.response.ok && next.response.data?.entries) this.transcript = next.response.data;
        this.pendingId = undefined;
      }
      this.error = undefined;
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
    } finally {
      this.loading = false;
      if (!this.root.activeElement) this.render();
    }
  }

  async request(type, payload = {}) {
    if (!this.envelope) throw new Error("Fabric bridge is not ready.");
    const id = crypto.randomUUID();
    this.pendingId = id;
    try {
      await this.contextValue.files.writeFile(`${BRIDGE_DIR}/${bridgeFileForSession(this.envelope.sessionId)}.request`, `${JSON.stringify({ id, type, ...payload })}\n`);
      this.notice = "Operation queued…";
      this.noticeError = false;
    } catch (error) {
      this.pendingId = undefined;
      this.notice = error instanceof Error ? error.message : String(error);
      this.noticeError = true;
    }
    this.render();
  }

  async command(text) {
    try {
      this.notice = `Running ${text}…`;
      this.noticeError = false;
      this.render();
      const result = await runSessionCommand(this.contextValue, text);
      this.notice = result.message || `${text} accepted.`;
    } catch (error) {
      this.notice = error instanceof Error ? error.message : String(error);
      this.noticeError = true;
    }
    this.render();
  }

  selectEntity(kind, id) {
    this.selectedEntity = { kind, id };
    this.transcript = undefined;
    void this.request("transcript", { kind, targetId: id, page: "latest" });
  }

  renderPrewalk() {
    const status = this.envelope?.prewalk ?? { state: "idle" };
    return `<div class="prewalk"><strong>Prewalk <span class="pill ${status.state === "idle" ? "idle" : "active"}">${escapeHtml(status.state)}</span></strong><input id="prewalk-task" placeholder="Optional task for the next Fabric boundary"><button class="primary" data-action="prewalk-arm">Arm</button><button class="secondary" data-command="/fabric prewalk --off">Cancel</button></div>`;
  }

  renderActivity(snapshot) {
    const runs = snapshot.runs ?? [];
    const selected = runs.find((run) => run.id === this.selectedRun) ?? runs[0];
    if (selected && !this.selectedRun) this.selectedRun = selected.id;
    const active = [...snapshot.agents, ...snapshot.actors].filter((item) => activeStatuses.has(item.status)).length;
    const calls = selected?.calls ?? [];
    return `<div class="metrics"><div class="metric"><span class="muted">Runs</span><b>${runs.length}</b></div><div class="metric"><span class="muted">Active</span><b>${active}</b></div><div class="metric"><span class="muted">Agents</span><b>${snapshot.agents.length}</b></div><div class="metric"><span class="muted">Actors</span><b>${snapshot.actors.length}</b></div></div>
      <div class="grid"><section class="pane"><h3>Fabric runs</h3><div class="list">${runs.length ? runs.map((run) => `<button class="row ${run.id === selected?.id ? "selected" : ""}" data-run="${escapeHtml(run.id)}"><span class="rowhead"><b>${escapeHtml(run.name)}</b><span class="pill ${statusClass(run.status)}">${escapeHtml(run.status)}</span></span><small class="muted">${shortId(run.id)} · ${elapsed(run.startedAt, snapshot.now)}</small></button>`).join("") : `<div class="empty">No Fabric executions yet.</div>`}</div></section>
      <section class="pane"><h3>${escapeHtml(selected?.name ?? "Activity")}</h3>${selected ? `<div class="phases">${selected.phases.map((phase) => `<span class="pill ${statusClass(phase.status)}">${escapeHtml(phase.name)} · ${escapeHtml(phase.status)}</span>`).join("")}</div><div class="list">${calls.map((call) => `<button class="row call" data-detail="${escapeHtml(encodeURIComponent(safeJson(call)))}"><span class="rowhead"><b>${escapeHtml(call.label || call.ref)}</b><span class="pill ${statusClass(call.status)}">${escapeHtml(call.status)}</span></span><small class="muted">${escapeHtml(call.ref)}${call.progress ? ` · ${escapeHtml(call.progress)}` : ""}</small></button>`).join("") || `<div class="empty">No calls in this run.</div>`}</div>` : `<div class="empty">Fabric is ready.</div>`}</section></div>
      ${this.renderRoster(snapshot)}`;
  }

  renderRoster(snapshot) {
    const cards = [
      ...snapshot.agents.map((item) => ({ ...item, kind: "agent" })),
      ...snapshot.actors.map((item) => ({ ...item, kind: "actor" })),
    ];
    return `<section class="pane" style="margin-top:10px"><h3>Agents & actors</h3><div class="roster">${cards.length ? cards.map((item) => `<article class="card entity"><div class="rowhead"><button class="link" data-entity-kind="${item.kind}" data-entity-id="${escapeHtml(item.id)}">${escapeHtml(item.name)}</button><span class="pill ${statusClass(item.status)}">${escapeHtml(item.status)}</span></div><div class="muted">${escapeHtml(item.kind)} · ${escapeHtml(item.runner)}${item.model ? ` · ${escapeHtml(item.model)}` : ""}</div><small>${escapeHtml(item.currentTool || item.task || item.instructions || "")}</small></article>`).join("") : `<div class="empty">No child participants.</div>`}</div>${this.renderEntityDetails(snapshot)}</section>`;
  }

  renderEntityDetails(snapshot) {
    if (!this.selectedEntity) return "";
    const list = this.selectedEntity.kind === "agent" ? snapshot.agents : snapshot.actors;
    const entity = list.find((item) => item.id === this.selectedEntity.id);
    if (!entity) return "";
    const entries = this.transcript?.entries ?? [];
    return `<div class="details card" style="padding:12px"><div class="rowhead"><div><b>${escapeHtml(entity.name)}</b> <span class="muted">${escapeHtml(entity.id)}</span></div><button class="secondary" data-action="transcript-latest">Latest</button></div><div class="controls"><input id="participant-message" placeholder="Message ${escapeHtml(entity.name)}"><select id="participant-delivery"><option value="followUp">Follow-up</option><option value="steer">Steer</option></select><button class="primary" data-action="participant-send">Send</button></div><div style="margin-top:7px"><button class="danger" data-action="participant-stop">Stop participant</button> <button class="secondary" data-action="transcript-older">Older transcript</button></div><details style="margin-top:10px"><summary>Runtime details</summary><pre>${escapeHtml(safeJson(entity))}</pre></details><h3 style="margin-top:12px">Transcript</h3><div class="transcript">${entries.length ? entries.map((entry) => `<article class="entry ${escapeHtml(entry.kind)}"><b>${escapeHtml(entry.label)}</b>${entry.toolName ? ` <span class="pill">${escapeHtml(entry.toolName)}</span>` : ""}${entry.text ? `<div>${escapeHtml(entry.text)}</div>` : ""}${entry.args ? `<pre>${escapeHtml(safeJson(entry.args))}</pre>` : ""}${entry.result !== undefined ? `<pre>${escapeHtml(safeJson(entry.result))}</pre>` : ""}</article>`).join("") : `<div class="empty">${this.pendingId ? "Loading transcript…" : "No transcript entries."}</div>`}</div></div>`;
  }

  renderTopology(snapshot) {
    const participants = snapshot.participants ?? [];
    const roots = participants.filter((item) => item.kind === "main" && item.id !== snapshot.main.id);
    const node = (item, kind) => `<article class="card node"><div class="rowhead"><b>${escapeHtml(item.name)}</b><span class="pill ${statusClass(item.status)}">${escapeHtml(item.status)}</span></div><small class="muted">${escapeHtml(kind)} · ${shortId(item.id)}</small></article>`;
    return `<section class="pane topology"><article class="card entity"><div class="rowhead"><b>◆ ${escapeHtml(snapshot.main.name)}</b><span class="pill ${statusClass(snapshot.main.status)}">${escapeHtml(snapshot.main.status)}</span></div><div class="muted">${escapeHtml(snapshot.main.model || "Pi host")} · ${escapeHtml(snapshot.main.cwd || "")}</div></article>
      <div class="trunk"><div class="branch-title">Participants</div><div class="nodes">${roots.map((item) => node(item, "session")).join("")}${snapshot.agents.map((item) => node(item, "agent")).join("")}${snapshot.actors.map((item) => node(item, "actor")).join("") || `<span class="muted">No child participants</span>`}</div></div>
      <div class="trunk"><div class="branch-title">Mesh state</div><div class="nodes">${snapshot.state.map((item) => `<article class="card node"><div class="rowhead"><b>${escapeHtml(item.label)}</b><span class="pill ${statusClass(item.status)}">${escapeHtml(item.status)}</span></div><small class="muted">${escapeHtml(item.key)}${item.owner ? ` · ${escapeHtml(item.owner)}` : ""}</small></article>`).join("") || `<span class="muted">No shared state</span>`}</div></div>
      <div class="trunk"><div class="branch-title">Recent traffic</div><div class="list">${snapshot.events.slice(-20).reverse().map((event) => `<div class="row"><b>${escapeHtml(event.topic || event.kind || "event")}</b><div class="muted">${escapeHtml(event.kind || "")} · ${elapsed(event.createdAt || event.timestamp, snapshot.now)}</div></div>`).join("") || `<span class="muted">No mesh events</span>`}</div></div></section>`;
  }

  renderConsole() {
    return `<section class="pane"><h3>Original /fabric command console</h3><p class="muted">Runs the registered pi-fabric 0.44.6 command in this session. Commands that open TUI-only overlays are replaced by the browser tabs here.</p><div class="console"><input id="console-command" value="/fabric " aria-label="Fabric command"><button class="primary" data-action="console-run">Run</button></div><div class="command-grid">${commands.map((command) => `<button data-command="/fabric ${command}">${escapeHtml(command)}</button>`).join("")}</div><pre class="console-output">${escapeHtml(this.notice || "Ready.")}</pre></section>`;
  }

  renderSettings() {
    const trusted = this.envelope.projectTrusted;
    return `<div class="settings-grid"><section class="pane editor-card"><div class="editor-head"><div><b>Project Fabric JSON</b><div class="muted">.pi/fabric.json · ${trusted ? "trusted" : "untrusted/read-only"}</div></div><button class="primary" data-action="save-project" ${trusted ? "" : "disabled"}>Save</button></div><textarea id="project-settings" spellcheck="false" ${trusted ? "" : "disabled"}>${escapeHtml(this.projectDraft ?? "Project settings are unavailable for an untrusted workspace.")}</textarea></section><section class="pane editor-card"><div class="editor-head"><div><b>Global Fabric JSON</b><div class="muted">Pi agent profile · bridged by the companion extension</div></div><button class="primary" data-action="save-global">Save</button></div><textarea id="global-settings" spellcheck="false">${escapeHtml(this.globalDraft ?? "{}")}</textarea></section></div><section class="pane" style="margin-top:10px"><button class="danger" data-command="/fabric reload">Reload Fabric runtime</button> <span class="muted">Save applies live-safe values; reload rebuilds mesh, agents, MCP, and retention state.</span></section>`;
  }

  render() {
    const envelope = this.envelope;
    const snapshot = envelope?.snapshot;
    const online = Boolean(envelope && Date.now() - envelope.generatedAt < 5_000);
    const content = !snapshot ? `<div class="empty">${escapeHtml(this.error || "Waiting for the pi-fabric companion extension…")}</div>` : this.tab === "activity" ? this.renderActivity(snapshot) : this.tab === "topology" ? this.renderTopology(snapshot) : this.tab === "console" ? this.renderConsole() : this.renderSettings();
    this.root.innerHTML = `<style>${styles}</style><div class="shell"><header class="hero"><div class="brand"><span class="mark">F</span><div><strong>Pi Fabric</strong><span class="muted">Web control plane · ${escapeHtml(envelope?.fabricVersion ?? "0.44.6")}</span></div></div><div class="live"><span class="dot ${online ? "live" : ""}"></span><span>${online ? `${escapeHtml(snapshot.main.status)} · ${elapsed(envelope.generatedAt)}` : snapshot ? `bridge stale · ${elapsed(envelope.generatedAt)}` : "bridge offline"}</span></div></header><nav class="tabs">${["activity", "topology", "console", "settings"].map((tab) => `<button data-tab="${tab}" class="${this.tab === tab ? "selected" : ""}">${tab[0].toUpperCase() + tab.slice(1)}</button>`).join("")}</nav>${this.notice && this.tab !== "console" ? `<div class="notice ${this.noticeError ? "error" : ""}">${escapeHtml(this.notice)}</div>` : ""}${snapshot && this.tab !== "settings" && this.tab !== "console" ? this.renderPrewalk() : ""}${content}</div>`;
    this.bind();
  }

  bind() {
    this.root.querySelectorAll("[data-tab]").forEach((button) => button.onclick = () => { this.tab = button.dataset.tab; this.render(); });
    this.root.querySelectorAll("[data-command]").forEach((button) => button.onclick = () => void this.command(button.dataset.command));
    this.root.querySelectorAll("[data-run]").forEach((button) => button.onclick = () => { this.selectedRun = button.dataset.run; this.render(); });
    this.root.querySelectorAll("[data-entity-id]").forEach((button) => button.onclick = () => this.selectEntity(button.dataset.entityKind, button.dataset.entityId));
    this.root.querySelectorAll("[data-detail]").forEach((button) => button.onclick = () => { try { this.notice = safeJson(JSON.parse(decodeURIComponent(button.dataset.detail))); } catch { this.notice = "Unable to decode details."; } this.noticeError = false; this.render(); });
    const action = (name, fn) => { const element = this.root.querySelector(`[data-action="${name}"]`); if (element) element.onclick = fn; };
    action("prewalk-arm", () => { const task = this.root.querySelector("#prewalk-task")?.value.trim(); void this.command(`/fabric prewalk${task ? ` ${task}` : ""}`); });
    action("console-run", () => { const input = this.root.querySelector("#console-command"); if (input?.value.trim()) void this.command(input.value.trim()); });
    const consoleInput = this.root.querySelector("#console-command"); if (consoleInput) consoleInput.onkeydown = (event) => { if (event.key === "Enter") void this.command(consoleInput.value.trim()); };
    action("participant-send", () => { const message = this.root.querySelector("#participant-message")?.value; const delivery = this.root.querySelector("#participant-delivery")?.value; if (message?.trim()) void this.request("message", { targetId: this.selectedEntity.id, message, delivery }); });
    action("participant-stop", () => void this.request("stop", { targetId: this.selectedEntity.id }));
    action("transcript-older", () => void this.request("transcript", { ...this.selectedEntity, targetId: this.selectedEntity.id, page: "older" }));
    action("transcript-latest", () => void this.request("transcript", { ...this.selectedEntity, targetId: this.selectedEntity.id, page: "latest" }));
    const project = this.root.querySelector("#project-settings"); if (project) project.oninput = () => { this.projectDraft = project.value; };
    const global = this.root.querySelector("#global-settings"); if (global) global.oninput = () => { this.globalDraft = global.value; };
    const save = (scope, draft) => { try { void this.request("save-settings", { scope, config: JSON.parse(draft) }); } catch (error) { this.notice = error.message; this.noticeError = true; this.render(); } };
    action("save-project", () => save("project", this.projectDraft));
    action("save-global", () => save("global", this.globalDraft));
  }
}

if (globalThis.customElements && !customElements.get(TAG)) customElements.define(TAG, FabricDashboard);

const hasSession = (context) => Boolean(selectedSessionId(context));
export default {
  apiVersion: 1,
  name: "Pi Fabric Web",
  activate: ({ pluginId, html, svg }) => ({
    contributions: {
      actions: [
        { id: "open", title: "Open Fabric dashboard", description: "Open the live Pi Fabric Web control plane", group: "Pi Fabric", enabled: hasSession, disabledReason: () => "Open a Pi session first.", run: (context) => context.selectWorkspaceTool(`${pluginId}:dashboard`) },
        { id: "reload", title: "Reload Fabric runtime", description: "Run /fabric reload in the active session", group: "Pi Fabric", enabled: hasSession, run: (context) => runSessionCommand({ ...context, machine: context.state.selectedMachine, workspace: context.state.selectedWorkspace }, "/fabric reload") },
        { id: "prewalk", title: "Arm Fabric prewalk", description: "Run /fabric prewalk in the active session", group: "Pi Fabric", enabled: hasSession, run: (context) => runSessionCommand({ ...context, machine: context.state.selectedMachine, workspace: context.state.selectedWorkspace }, "/fabric prewalk") },
      ],
      workspacePanels: [{
        id: "dashboard",
        title: "Fabric",
        order: 71,
        icon: svg`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z"/><path d="m4 7 8 4 8-4M12 11v10"/></svg>`,
        badge: (context) => {
          const snapshot = cache.get(cacheKey(context))?.snapshot;
          const count = snapshot ? [...snapshot.agents, ...snapshot.actors].filter((item) => activeStatuses.has(item.status)).length : 0;
          return count || undefined;
        },
        render: (context) => html`<pi-fabric-web-dashboard .context=${context}></pi-fabric-web-dashboard>`,
      }],
    },
  }),
};
