// The renderer can request only the bundled starter recipe, never a URL or command.
function registerStarter({ ipcMain, dialog, ollama, loaded, window, origin }) {
  let active;
  function allowed(event) {
    const win = window();
    return (
      win &&
      !win.isDestroyed() &&
      event.sender === win.webContents &&
      event.senderFrame === win.webContents.mainFrame &&
      new URL(event.senderFrame.url).origin === origin()
    );
  }
  ipcMain.on("starter:cancel", (event) => {
    if (allowed(event)) active?.abort();
  });
  ipcMain.handle("starter:install", async (event) => {
    if (!allowed(event) || active) throw new Error("Setup is unavailable.");
    const controller = new AbortController();
    const { signal } = controller;
    active = controller;
    const send = (text) => {
      if (!signal.aborted && allowed(event)) event.sender.send("starter:progress", text);
    };
    try {
      const { response } = await dialog.showMessageBox(window(), {
        type: "question",
        title: "Local model setup",
        message: "Set up Ollama on this computer?",
        detail:
          "Ergo will install or start Ollama and download any missing starter models (" +
          ollama.STARTER_MODELS.join(", ") +
          "). This can use several GB. Ergo will start this engine on future launches.",
        buttons: ["Cancel", "Set up Ollama"],
        defaultId: 0,
        cancelId: 0,
      });
      if (response !== 1 || !allowed(event)) return false;
      const current = await ollama.state();
      const progress = (name) => {
        let previous;
        return ({ done, total, status }) => {
          const text =
            name + (total ? " · " + Math.round((100 * done) / total) + "%" : status ? " · " + status : "…");
          if (text !== previous) send(text);
          previous = text;
        };
      };
      signal.throwIfAborted();
      if (current.state === "missing") {
        send("Downloading Ollama…");
        await ollama.install(progress("Ollama"), signal);
      }
      signal.throwIfAborted();
      if (current.state !== "ready") {
        send("Starting Ollama…");
        await ollama.start();
      }
      for (const name of ollama.STARTER_MODELS) {
        signal.throwIfAborted();
        if (!current.models.some((m) => m === name || m === name + ":latest")) {
          send("Downloading " + name + "…");
          await ollama.pull(name, progress(name), signal);
        }
      }
      signal.throwIfAborted();
      loaded.config.startOllama = true;
      loaded.save();
      return true;
    } catch (error) {
      if (signal.aborted) return false;
      throw error;
    } finally {
      active = null;
    }
  });
}
module.exports = { registerStarter };
