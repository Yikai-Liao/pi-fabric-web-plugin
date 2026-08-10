// PI WEB does not yet expose command execution or the selected session id to plugins.
// Keep this intentionally small: the dashboard uses stable workspace helpers everywhere else.
export function selectedSessionId(context) {
  const session = context?.state?.selectedSession;
  return session && typeof session === "object" && typeof session.id === "string" ? session.id : undefined;
}

export function sessionApiPrefix(machineId, baseUrl = globalThis.document?.baseURI ?? globalThis.location?.href) {
  const deploymentPath = baseUrl ? new URL(".", baseUrl).pathname.replace(/\/$/, "") : "";
  const api = `${deploymentPath}/api`;
  return machineId === "local" ? api : `${api}/machines/${encodeURIComponent(machineId)}`;
}

export async function runSessionCommand(context, text, fetchImpl = fetch) {
  const sessionId = selectedSessionId(context);
  if (!sessionId) throw new Error("Open a Pi session first.");
  const machineId = context.machine?.id ?? context.state?.selectedMachine?.id ?? "local";
  const prefix = sessionApiPrefix(machineId);
  const response = await fetchImpl(`${prefix}/sessions/${encodeURIComponent(sessionId)}/commands/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cwd: context.workspace.path, text }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `${response.status} ${response.statusText}`);
  if (result.type === "unsupported") throw new Error(result.message || "Command is not supported.");
  return result;
}
