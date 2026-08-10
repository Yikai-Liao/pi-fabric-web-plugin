const hasSession = (context) => Boolean(context.state.selectedSession);

function insert(prompt, command) {
  prompt.insertText(command);
}

const commandAction = (id, title, description, command) => ({
  id,
  title,
  description,
  group: "Pi Fabric",
  enabled: hasSession,
  disabledReason: () => "Open or start a Pi session first.",
  run: (context) => insert(context.prompt, command),
});

export default {
  apiVersion: 1,
  name: "Pi Fabric",
  activate: ({ html }) => ({
    contributions: {
      actions: [
        commandAction("dashboard", "Open Fabric dashboard", "Insert /fabric dashboard into the Pi prompt", "/fabric dashboard"),
        commandAction("status", "Show Fabric status", "Insert /fabric status into the Pi prompt", "/fabric status"),
        commandAction("settings", "Open Fabric settings", "Insert /fabric settings into the Pi prompt", "/fabric settings"),
        commandAction("reload", "Reload Fabric", "Insert /fabric reload into the Pi prompt", "/fabric reload"),
        commandAction("prewalk", "Start Fabric prewalk", "Insert /fabric prewalk into the Pi prompt", "/fabric prewalk "),
      ],
      workspacePanels: [
        {
          id: "panel",
          title: "Fabric",
          order: 71,
          visible: hasSession,
          render: ({ prompt }) => html`
            <section>
              <p><strong>Pi Fabric</strong> runs in the Pi session daemon and exposes the <code>fabric_exec</code> tool.</p>
              <p>Use a button to insert a Fabric command, then send the prompt.</p>
              <div>
                <button @click=${() => insert(prompt, "/fabric dashboard")}>Dashboard</button>
                <button @click=${() => insert(prompt, "/fabric status")}>Status</button>
                <button @click=${() => insert(prompt, "/fabric settings")}>Settings</button>
                <button @click=${() => insert(prompt, "/fabric reload")}>Reload</button>
              </div>
              <p><small>For normal coding, just send a task: the agent can call <code>fabric_exec</code> directly when Fabric is loaded.</small></p>
            </section>
          `,
        },
      ],
    },
  }),
};
