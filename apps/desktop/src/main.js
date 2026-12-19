const { app, BrowserWindow, Menu, Notification, dialog, ipcMain, session, shell } = require("electron");
const path = require("node:path");
const { registerStarter } = require("./starter");

const { loadConfig } = require("./config");
const { layout: makeLayout } = require("./paths");
const { freePort } = require("./ports");
const { Postgres } = require("./postgres");
const { Services } = require("./services");
const ollama = require("./ollama");
const { Dictation } = require("./dictation");

app.setName("Ergo");

const isMac = process.platform === "darwin";
const icon = path.join(__dirname, "logo.png");
// ERGO_SMOKE=1 starts everything, checks it answers, and quits: used to test a build.
const smoke = process.env.ERGO_SMOKE === "1";
// An AppImage cannot use Chromium's setuid sandbox helper.
if (process.platform === "linux" && process.env.APPIMAGE) app.commandLine.appendSwitch("no-sandbox");

let layout;
let loaded;
let database;
let services;
let dictation;
let setupWindow = null;
let mainWindow = null;
let quitting = false;
const steps = new Map();

// ---- the setup window --------------------------------------------------------

function showSetup() {
  setupWindow = new BrowserWindow({
    icon,
    width: 580,
    height: 560,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: "Ergo",
    ...(isMac ? { titleBarStyle: "hiddenInset" } : { autoHideMenuBar: true }),
    backgroundColor: "#1b1b1d",
    show: false,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true },
  });
  setupWindow.once("ready-to-show", () => setupWindow?.show());
  setupWindow.on("closed", () => {
    setupWindow = null;
    // Closing the setup window before the app is open means the person gave up.
    if (!mainWindow && !quitting) app.quit();
  });
  void setupWindow.loadFile(path.join(__dirname, "setup.html"));
  setupWindow.webContents.on("did-finish-load", () => {
    for (const step of steps.values()) setupWindow?.webContents.send("setup:update", step);
  });
}

let lastWorking = null;

function step(id, title, state, extra = {}) {
  const data = { id, title, state, ...extra };
  if (state === "working") lastWorking = { id, title };
  steps.set(id, data);
  setupWindow?.webContents.send("setup:update", data);
}

// ---- starting everything -----------------------------------------------------

async function startServices() {
  const firstRun = !database.initialised;

  step("database", "Private database", "working", { detail: firstRun ? "Creating it on this computer…" : "Starting…" });
  if (firstRun) await database.init();
  const dbPort = await freePort();
  await database.start(dbPort);
  const applied = await services.migrate();
  step("database", "Private database", "done", { detail: applied.length ? "Ready" : "Up to date" });

  step("app", "Ergo", "working", { detail: "Starting…" });
  await services.start();
  step("app", "Ergo", "done", { detail: "Running" });
  return firstRun;
}

// ---- the app window ----------------------------------------------------------

function openMain() {
  const origin = new URL(services.webUrl).origin;
  mainWindow = new BrowserWindow({
    icon,
    width: 1280,
    height: 860,
    minWidth: 760,
    minHeight: 560,
    title: "Ergo",
    // On a Mac there is no title bar: the page runs to the top edge, with the window buttons floating over it.
    ...(isMac ? { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 16, y: 18 } } : { autoHideMenuBar: true }),
    backgroundColor: "#f7f8fa",
    show: false,
    webPreferences: { preload: path.join(__dirname, "preload-main.js"), contextIsolation: true, sandbox: true, spellcheck: true },
  });
  // A thin strip along the top edge drags the window, since there is no title bar to grab.
  mainWindow.webContents.on("dom-ready", () => {
    void mainWindow?.webContents.executeJavaScript("document.documentElement.dataset.shell = 'desktop'");
  });
  mainWindow.webContents.on("did-finish-load", () => {
    if (!isMac) return;
    void mainWindow?.webContents.insertCSS(
      "html::before { content: ''; position: fixed; top: 0; left: 0; right: 0; height: 14px; z-index: 2147483647; -webkit-app-region: drag; pointer-events: auto; }",
    );
  });
  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
    setupWindow?.close();
  });
  mainWindow.on("closed", () => (mainWindow = null));
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== origin) {
      event.preventDefault();
      if (/^https?:/.test(url)) void shell.openExternal(url);
    }
  });
  // The microphone (dictation) and the clipboard, for Ergo's own page only.
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
    const same = contents.getURL().startsWith(origin);
    callback(same && ["media", "clipboard-sanitized-write", "notifications", "fullscreen"].includes(permission));
  });
  void mainWindow.loadURL(`${origin}/chat`);
}

function buildMenu() {
  const files = isMac ? "Finder" : process.platform === "win32" ? "File Explorer" : "the file manager";
  const template = [
    {
      label: "Ergo",
      submenu: [
        ...(isMac ? [{ role: "about", label: "About Ergo" }] : []),
        { type: "separator" },
        ...(isMac ? [{ role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" }] : []),
        { role: "quit", label: "Quit Ergo" },
      ],
    },
    { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    { label: "View", submenu: [{ role: "reload" }, { role: "forceReload" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }, { role: "toggleDevTools" }] },
    { label: "Window", submenu: [{ role: "minimize" }, ...(isMac ? [{ role: "zoom" }, { type: "separator" }, { role: "front" }] : [{ role: "close" }])] },
    {
      label: "Help",
      submenu: [
        { label: `Show Logs in ${files}`, click: () => void shell.openPath(layout.logs) },
        { label: `Show Data in ${files}`, click: () => void shell.openPath(layout.data) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---- lifecycle ---------------------------------------------------------------

async function main() {
  if (isMac && !app.isPackaged) app.dock?.setIcon(icon);
  layout = makeLayout(app);
  loaded = loadConfig(layout.data);
  ollama.configure({ dir: path.join(layout.data, "ollama"), logDir: layout.logs });
  database = new Postgres({ dir: layout.postgres, dataDir: layout.pgData, logDir: layout.logs, password: loaded.config.dbPassword });
  const ports = { api: await freePort(), web: await freePort() };
  services = new Services({ layout, config: loaded.config, database, ports });

  dictation = new Dictation(layout.root);
  ipcMain.on("reply:notify", (event, body) => {
    const win = mainWindow;
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
        new URL(event.senderFrame.url).origin !== new URL(services.webUrl).origin ||
        typeof body !== "string" || !body.trim() || !Notification.isSupported()) return;
    // The renderer plays the custom MP3 once, including when the window is minimized.
    const notice = new Notification({ title: "Ergo", body: body.slice(0, 360), silent: true, icon });
    notice.once("click", () => {
      if (win.isDestroyed()) return;
      if (isMac) app.show();
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    });
    notice.on("failed", (_event, error) => console.warn("Reply notification unavailable", error));
    notice.show();
  });
  ipcMain.handle("choose-project-folder",async event=>{
    if(!mainWindow||event.sender!==mainWindow.webContents||event.senderFrame!==mainWindow.webContents.mainFrame||new URL(event.senderFrame.url).origin!==new URL(services.webUrl).origin)return null;
    const selected=await dialog.showOpenDialog(mainWindow,{title:"Link project folder",properties:["openDirectory"]});
    return selected.canceled?null:selected.filePaths[0];
  });
  ipcMain.on("dictation:start", (event, lang) => {
    // Only Ergo's own page may use the microphone this way.
    if (!event.senderFrame?.url.startsWith(services.webUrl)) return;
    dictation.start(lang, (data) => {
      if (!event.sender.isDestroyed()) event.sender.send("dictation:event", data);
    });
  });
  ipcMain.on("dictation:stop", () => dictation.stop());

  registerStarter({ipcMain,dialog,ollama,loaded,window:()=>mainWindow,origin:()=>new URL(services.webUrl).origin});
  buildMenu();
  showSetup();
  try {
    await startServices();
    if(process.env.ERGO_TEST_INKLING==="1"){
      const url=services.webUrl;
      const set=async (route,method,data)=>{
        const result=await fetch(url+"/api/"+route,{method,headers:{origin:url,"content-type":"application/json"},body:JSON.stringify(data)});
        if(!result.ok)throw Error("Could not configure "+route+" for the local test.");
      };
      await set("models/selected","PUT",{engine:"inkling",model:"DeepSeek V4.1 Flash 1214 oQ4e"});
      await set("me","PATCH",{reasoningEffort:"none"});
    }
    // Only restart an engine the person deliberately set up through Ergo.
    if (loaded.config.startOllama && !smoke && process.env.ERGO_SKIP_MODELS !== "1") {
      const status = await ollama.state();
      if (status.state === "installed") await ollama.start().catch(error => console.warn(error.message));
    }
    if (smoke) return await runSmoke();
    openMain();
  } catch (error) {
    const where = lastWorking ?? { id: "error", title: "Ergo" };
    step(where.id, where.title, "error", { detail: String(error.message ?? error).slice(0, 400) });
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (smoke) {
      console.error(`ERGO_SMOKE_FAIL ${String(error.message ?? error)}`);
      process.exitCode = 1;
      return app.quit();
    }
    const { response } = await dialog.showMessageBox({
      type: "error",
      message: "Ergo could not start",
      detail: `${String(error.message ?? error).slice(0, 600)}\n\nThe logs are in ${layout.logs}.`,
      buttons: ["Show Logs", "Quit"],
      defaultId: 1,
    });
    if (response === 0) await shell.openPath(layout.logs);
    app.quit();
    if (smoke) process.exitCode = 1;
  }
}

/** Checks the running app end to end, prints the result and quits. */
async function runSmoke() {
  const { waitFor } = require("./services");
  const checks = [`http://127.0.0.1:${services.ports.api}/health`, `${services.webUrl}/chat`];
  for (const url of checks) await waitFor(url, { seconds: 30 });
  const url=services.webUrl;
  const api=async (route,data)=>{
    const response=await fetch(url+"/api/"+route,{headers:{origin:url,"Content-Type":"application/json"},...(data?{method:"POST",body:JSON.stringify(data)}:{})});
    if(!response.ok)throw Error("Smoke check failed for "+route+" ("+response.status+")");
    return response.json();
  };
  const chat=await api("workspace",{action:"create",temporary:true});
  const thread=await api("thread?chat="+chat.id);
  if(thread.conversation.id!==chat.id||thread.messages.length!==0)throw Error("Unexpected conversation state");
  await api("workspace",{action:"delete",id:chat.id});
  console.log(`ERGO_SMOKE_OK ${JSON.stringify({ platform: process.platform, arch: process.arch, web: services.webUrl })}`);
  app.quit();
}

async function shutdown() {
  dictation?.stop();
  ollama.stop();
  services?.stop();
  await database?.stop();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const window = mainWindow ?? setupWindow;
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });
  app.whenReady().then(main);
  app.on("window-all-closed", () => {
    if (!smoke) app.quit();
  });
  app.on("activate", () => {
    if (!mainWindow && services?.children.length) openMain();
  });
  app.on("before-quit", (event) => {
    if (quitting) return;
    quitting = true;
    event.preventDefault();
    void shutdown().finally(() => app.exit(0));
  });
}
