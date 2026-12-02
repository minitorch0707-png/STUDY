// LectureLab desktop app (Electron).
//
// What happens when a student opens the app:
//   1. A small loading window appears.
//   2. The LectureLab server starts in the background, using the copy of
//      Node.js bundled inside the app (nothing to install).
//   3. The main window opens. On first run, the app shows the one-click AI
//      setup, which downloads the free AI engine and model onto this computer.
// Everything runs locally; the only network calls are downloads, update
// checks, and (for Pro) checking a licence key with the store.

const { app, BrowserWindow, Menu, dialog, nativeTheme, session, shell, systemPreferences } = require("electron");
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const REPO = "minitorch0707-png/study";
const PREFERRED_PORT = 47321;
const isDev = !app.isPackaged;

let server = null;
let mainWindow = null;
let splash = null;
let baseUrl = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

const paths = () => {
  const userData = app.getPath("userData");
  return {
    data: path.join(userData, "data"),
    log: path.join(userData, "server.log"),
    server: isDev ? path.join(__dirname, "..", ".next", "standalone") : path.join(process.resourcesPath, "server"),
    node: isDev
      ? process.env.LECTURELAB_NODE || (fs.existsSync(path.join(__dirname, "resources", "node", nodeName())) ? path.join(__dirname, "resources", "node", nodeName()) : "node")
      : path.join(process.resourcesPath, "node", nodeName()),
  };
};
function nodeName() {
  return process.platform === "win32" ? "node.exe" : "node";
}

function freePort(preferred) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => {
      const s2 = net.createServer();
      s2.listen(0, "127.0.0.1", () => {
        const p = s2.address().port;
        s2.close(() => resolve(p));
      });
    });
    s.listen(preferred, "127.0.0.1", () => s.close(() => resolve(preferred)));
  });
}

async function waitForServer(url, ms = 90_000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (server && server.exitCode !== null) return false;
    try {
      const r = await fetch(`${url}/api/status`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function startServer() {
  const p = paths();
  fs.mkdirSync(p.data, { recursive: true });
  const port = await freePort(PREFERRED_PORT);
  baseUrl = `http://127.0.0.1:${port}`;
  const log = fs.openSync(p.log, "a");
  fs.writeSync(log, `\n--- ${new Date().toISOString()} starting LectureLab ${app.getVersion()} on ${baseUrl}\n`);
  server = spawn(p.node, [path.join(p.server, "server.js")], {
    cwd: p.server,
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      LECTURELAB_DATA_DIR: p.data,
      LECTURELAB_DESKTOP: "1",
      LECTURELAB_APP_VERSION: app.getVersion(),
    },
    stdio: ["ignore", log, log],
    windowsHide: true,
    // Own process group on Mac/Linux, so quitting stops the server AND the AI engine it started.
    detached: process.platform !== "win32",
  });
  server.on("exit", (code) => {
    if (!quitting) {
      dialog.showErrorBox("LectureLab stopped", `The LectureLab engine stopped unexpectedly (code ${code}).\n\nDetails are in:\n${p.log}\n\nPlease restart the app.`);
      app.quit();
    }
  });
  return waitForServer(baseUrl);
}

function stopServer() {
  if (!server || server.exitCode !== null) return;
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { windowsHide: true });
    else process.kill(-server.pid, "SIGTERM");
  } catch {
    try {
      server.kill();
    } catch {
      /* already stopped */
    }
  }
}

// Dusk is dark by default, so the window opens on the slate (no light flash before the page paints).
const bg = () => "#0e1017";

function createSplash() {
  splash = new BrowserWindow({ width: 420, height: 300, frame: false, resizable: false, show: false, backgroundColor: bg(), webPreferences: { sandbox: true } });
  splash.loadFile(path.join(__dirname, "splash.html"));
  splash.once("ready-to-show", () => splash && splash.show());
}

function isAppUrl(url) {
  return baseUrl && url.startsWith(baseUrl);
}

/**
 * Microphone (for recording lectures) is allowed for LectureLab's own pages
 * only. On macOS this shows the system "allow microphone" prompt once.
 * Every other permission request from web content is refused.
 */
function setupPermissions() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler(async (wc, permission, callback, details) => {
    const own = isAppUrl(details.requestingUrl || wc.getURL());
    if (permission === "media" && own) {
      const wantsAudioOnly = !details.mediaTypes || details.mediaTypes.every((t) => t === "audio");
      if (!wantsAudioOnly) return callback(false);
      if (process.platform === "darwin") {
        try {
          return callback(await systemPreferences.askForMediaAccess("microphone"));
        } catch {
          return callback(false);
        }
      }
      return callback(true);
    }
    if ((permission === "clipboard-sanitized-write" || permission === "fullscreen") && own) return callback(true);
    callback(false);
  });
  ses.setPermissionCheckHandler((wc, permission, origin) => (permission === "media" || permission === "clipboard-sanitized-write" ? isAppUrl(origin) : false));
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: "LectureLab",
    backgroundColor: bg(),
    webPreferences: { contextIsolation: true, sandbox: true, plugins: true, preload: path.join(__dirname, "preload.js") },
  });
  // Links to websites (YouTube, Wikipedia, the store) open in the normal browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAppUrl(url)) return { action: "allow", overrideBrowserWindowOptions: { width: 1000, height: 800, backgroundColor: bg() } };
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (e, url) => {
    if (!isAppUrl(url)) {
      e.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });
  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    if (splash) {
      splash.destroy();
      splash = null;
    }
  });
  mainWindow.on("closed", () => (mainWindow = null));
  mainWindow.loadURL(baseUrl);
}

function buildMenu() {
  const isMac = process.platform === "darwin";
  const p = paths();
  const template = [
    ...(isMac ? [{ role: "appMenu" }] : []),
    { role: "fileMenu" },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [{ role: "reload" }, { role: "forceReload" }, ...(isDev ? [{ role: "toggleDevTools" }] : []), { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        { label: "Check for updates…", click: () => checkForUpdates(true) },
        { label: "Report a problem", click: () => shell.openExternal(`https://github.com/${REPO}/issues/new/choose`) },
        { label: "LectureLab on GitHub", click: () => shell.openExternal(`https://github.com/${REPO}`) },
        { type: "separator" },
        { label: "Show my data folder", click: () => shell.openPath(p.data) },
        { label: "Show log file", click: () => shell.showItemInFolder(p.log) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------- Updates
// Windows: electron-updater downloads updates in the background and installs
// them on restart. Mac: our own updater (mac-updater.js) does the same without
// a paid Apple certificate: download in the background, then swap the app and
// reopen it when the student clicks Restart (or on quit).
function newer(a, b) {
  const pa = a.replace(/^v/, "").split(".").map(Number);
  const pb = b.replace(/^v/, "").split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

function log(message) {
  try {
    fs.appendFileSync(paths().log, `[${new Date().toISOString()}] ${message}\n`);
  } catch {
    /* logging must never break the app */
  }
}

let pendingMacUpdate = null; // { version, install(relaunch) }
let checking = false;

async function askToRestart(version, onRestart) {
  const res = await dialog.showMessageBox({
    type: "info",
    buttons: ["Restart now", "Later"],
    defaultId: 0,
    message: `LectureLab ${version} is ready`,
    detail: "Restart to finish updating (takes a few seconds). Your courses and progress are kept. If you choose Later, it installs the next time you quit.",
  });
  if (res.response === 0) onRestart();
}

async function checkForUpdates(manual = false) {
  if (isDev) {
    if (manual) dialog.showMessageBox({ message: "Updates are only checked in the installed app." });
    return;
  }
  if (process.platform === "win32") {
    try {
      const { autoUpdater } = require("electron-updater");
      autoUpdater.autoInstallOnAppQuit = true;
      autoUpdater.once("update-downloaded", (info) => askToRestart(info.version, () => autoUpdater.quitAndInstall()));
      const r = await autoUpdater.checkForUpdates();
      if (manual && (!r || !r.isUpdateAvailable)) dialog.showMessageBox({ message: "You're on the latest version." });
    } catch (e) {
      if (manual) dialog.showMessageBox({ type: "warning", message: "Couldn't check for updates.", detail: String(e && e.message) });
    }
    return;
  }

  // Linux (Chromebooks): point to the new .deb; installing it keeps your courses.
  if (process.platform === "linux") {
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(10_000) });
      const rel = await r.json();
      if (rel.tag_name && newer(rel.tag_name, app.getVersion())) {
        const arm = process.arch === "arm64";
        const asset = (rel.assets || []).find((a) => a.name === `LectureLab-Chromebook-${arm ? "arm64" : "amd64"}.deb`);
        const res = await dialog.showMessageBox({
          type: "info",
          buttons: ["Download update", "Later"],
          message: `LectureLab ${rel.tag_name.replace(/^v/, "")} is available`,
          detail: "When it's downloaded, open it in the Files app and choose Install with Linux. Your courses and progress are kept.",
        });
        if (res.response === 0) shell.openExternal(asset ? asset.browser_download_url : rel.html_url);
      } else if (manual) dialog.showMessageBox({ message: "You're on the latest version." });
    } catch (e) {
      if (manual) dialog.showMessageBox({ type: "warning", message: "Couldn't check for updates.", detail: String(e && e.message) });
    }
    return;
  }

  // macOS
  if (pendingMacUpdate) return askToRestart(pendingMacUpdate.version, restartIntoUpdate);
  if (checking) return;
  checking = true;
  const { prepareMacUpdate, canSelfUpdate } = require("./mac-updater");
  try {
    if (!canSelfUpdate(app)) {
      // Running from the disk image, or macOS put it in a temporary location: fall back to a manual download.
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(10_000) });
      const rel = await r.json();
      if (rel.tag_name && newer(rel.tag_name, app.getVersion())) {
        const res = await dialog.showMessageBox({
          type: "info",
          buttons: ["Download update", "Later"],
          message: `LectureLab ${rel.tag_name.replace(/^v/, "")} is available`,
          detail: "To get automatic one-click updates from now on, make sure LectureLab is in your Applications folder (drag it there from the download), then open it from Applications.",
        });
        if (res.response === 0) shell.openExternal(rel.html_url);
      } else if (manual) dialog.showMessageBox({ message: "You're on the latest version." });
      return;
    }
    if (manual) mainWindow?.setProgressBar(2); // indeterminate while checking
    const update = await prepareMacUpdate({
      app,
      repo: REPO,
      newer,
      onProgress: (f) => mainWindow?.setProgressBar(Math.max(0.01, Math.min(1, f))),
      log: (m) => log(m),
    });
    mainWindow?.setProgressBar(-1);
    if (!update) {
      if (manual) dialog.showMessageBox({ message: "You're on the latest version." });
      return;
    }
    pendingMacUpdate = update;
    await askToRestart(update.version, restartIntoUpdate);
  } catch (e) {
    mainWindow?.setProgressBar(-1);
    log(`Update check failed: ${e && e.message}`);
    if (manual) dialog.showMessageBox({ type: "warning", message: "Couldn't update right now.", detail: String(e && e.message) });
  } finally {
    checking = false;
  }
}

function restartIntoUpdate() {
  if (!pendingMacUpdate) return;
  pendingMacUpdate.install(true);
  pendingMacUpdate = null;
  app.quit();
}

// ---------------------------------------------------------------- Lifecycle
app.whenReady().then(async () => {
  buildMenu();
  setupPermissions();
  createSplash();
  const ok = await startServer();
  if (!ok) {
    dialog.showErrorBox("LectureLab couldn't start", `Something went wrong while starting.\n\nPlease restart the app. If it keeps happening, use Help → Report a problem and attach:\n${paths().log}`);
    app.quit();
    return;
  }
  createMainWindow();
  setTimeout(() => checkForUpdates(false), 15_000);
  setInterval(() => checkForUpdates(false), 6 * 3600_000);
});

app.on("activate", () => {
  if (!mainWindow && baseUrl) createMainWindow();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("before-quit", () => {
  quitting = true;
  stopServer();
  // A downloaded Mac update the student postponed installs now (without reopening).
  if (pendingMacUpdate) {
    pendingMacUpdate.install(false);
    pendingMacUpdate = null;
  }
});
