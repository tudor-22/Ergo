const { contextBridge, ipcRenderer } = require("electron");

// Only expose the specific actions needed by the local workspace.
contextBridge.exposeInMainWorld("ergoDesktop", {
  setupLocalModel: (progress) => {
    const report = (_, text) => progress(text);
    ipcRenderer.on("starter:progress", report);
    return ipcRenderer.invoke("starter:install").finally(() => ipcRenderer.removeListener("starter:progress", report));
  },
  cancelLocalModel: () => ipcRenderer.send("starter:cancel"),
  notifyReply: (body) => ipcRenderer.send("reply:notify", body),
  chooseFolder: () => ipcRenderer.invoke("choose-project-folder"),
  dictation: {
    start: (lang) => ipcRenderer.send("dictation:start", String(lang || "")),
    stop: () => ipcRenderer.send("dictation:stop"),
    onEvent: (callback) => {
      const listener = (_event, data) => callback(data);
      ipcRenderer.on("dictation:event", listener);
      return () => ipcRenderer.removeListener("dictation:event", listener);
    },
  },
});
