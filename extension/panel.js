// Runs in browser chrome, never in the Gmail DOM.
(async () => {
  const {api, call, settings, text} = PGP;
  const idle = document.getElementById("idle");
  const controls = document.getElementById("sessions");
  const surface = document.getElementById("surface");
  const window = await call(api.windows, "getCurrent");
  const prefs = await settings();
  const t = (en, de) => text(prefs.language, en, de);
  idle.textContent = t("Open a protected editor or message from Gmail.", "Öffne einen geschützten Editor oder eine Nachricht aus Gmail.");
  document.documentElement.lang = t("en", "de");
  const frames = new Map();
  let selected = "";
  let activeTab = null;

  function render() {
    const current = [...frames].filter(([, frame]) => frame.tab === activeTab);
    if (!current.some(([ticket]) => ticket === selected)) selected = current.at(-1)?.[0] ?? "";
    controls.replaceChildren();
    controls.hidden = current.length < 2;
    idle.hidden = !!selected;
    for (const [ticket, frame] of frames) frame.element.hidden = ticket !== selected;
    if (controls.hidden) return;
    for (const [index, [ticket, frame]] of current.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = frame.element.title + " " + (index + 1);
      button.setAttribute("aria-pressed", String(ticket === selected));
      button.addEventListener("click", event => {
        if (!event.isTrusted) return;
        selected = ticket;
        render();
      });
      controls.append(button);
    }
  }

  function remove(ticket) {
    frames.get(ticket)?.element.remove();
    frames.delete(ticket);
  }

  const port = api.runtime.connect({name: "protected-sidebar"});
  port.onMessage.addListener(message => {
    if (message.op === "clear") {
      const existed = frames.has(message.ticket);
      remove(message.ticket);
      render();
      if (existed && !frames.size && api.sidePanel?.close) {
        try { void Promise.resolve(api.sidePanel.close({windowId: window.id})).catch(() => {}); }
        catch { /* Leave the cleared shell open if the browser cannot close it. */ }
      }
      return;
    }
    if (message.op !== "show" || message.tab !== activeTab || !["editor", "viewer"].includes(message.mode) ||
        frames.has(message.ticket)) return;
    if (message.mode === "viewer") {
      for (const [ticket, frame] of frames) if (frame.mode === "viewer") remove(ticket);
    }
    const element = document.createElement("iframe");
    element.title = message.mode === "editor" ? t("Protected editor", "Geschützter Editor") :
      t("Protected message", "Geschützte Nachricht");
    element.src = api.runtime.getURL(message.mode + ".html") + "#" + message.ticket + ":" + message.token;
    frames.set(message.ticket, {...message, element});
    selected = message.ticket;
    surface.append(element);
    render();
  });
  const activate = tab => {
    if (activeTab !== tab) {
      for (const [ticket, frame] of frames) if (frame.mode === "viewer") remove(ticket);
    }
    activeTab = tab;
    render();
    port.postMessage({op: "subscribe", windowId: window.id, tab});
  };
  api.tabs.onActivated.addListener(info => {
    if (info.windowId === window.id) activate(info.tabId);
  });
  api.tabs.onUpdated?.addListener((tab, change) => {
    if (change.status !== "loading") return;
    for (const [ticket, frame] of frames) if (frame.tab === tab && frame.mode === "viewer") remove(ticket);
    render();
  });
  api.tabs.onRemoved.addListener(tab => {
    for (const [ticket, frame] of frames) if (frame.tab === tab) remove(ticket);
    render();
  });
  // Message activity keeps Chromium's event worker available while private editors are open.
  const heartbeat = setInterval(() => port.postMessage({op: "heartbeat"}), 20000);
  port.onDisconnect.addListener(() => {
    clearInterval(heartbeat);
    void api.runtime.lastError;
    for (const [ticket, frame] of frames) if (frame.mode === "viewer") remove(ticket);
    render();
    idle.textContent = t("The protected connection closed. Reopen it from Gmail.", "Die geschützte Verbindung wurde geschlossen. Öffne sie erneut aus Gmail.");
  });
  const [tab] = await call(api.tabs, "query", {windowId: window.id, active: true});
  if (activeTab === null && tab) activate(tab.id);
})().catch(() => {
  document.getElementById("idle").textContent = "GmailPGP · Reload the sidebar / Seitenleiste neu öffnen";
});
