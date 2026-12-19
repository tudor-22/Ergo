const { contextBridge, ipcRenderer } = require("electron");

// The setup window can show progress, nothing else.
contextBridge.exposeInMainWorld("setup", {
  onUpdate: (callback) => ipcRenderer.on("setup:update", (_event, data) => callback(data)),
});
