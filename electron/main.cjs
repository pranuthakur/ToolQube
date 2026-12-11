/**
 * ToolQube — Electron main process
 *
 * Spawns the Next.js standalone production server locally and loads it in a
 * BrowserWindow. No remote URLs are used; everything runs on 127.0.0.1.
 */

const { app, BrowserWindow, dialog } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const HOSTNAME = "127.0.0.1";
const PORT = 3210;
const APP_URL = `http://${HOSTNAME}:${PORT}`;
const STARTUP_TIMEOUT_MS = 30_000;

let mainWindow = null;
let nextServer = null;
let quitting = false;

/* ------------------------------------------------------------------ */
/* Path resolution                                                     */
/* ------------------------------------------------------------------ */

/** Project root in dev; app resources dir when packaged. */
function getProjectRoot() {
  if (app.isPackaged) {
    // electron-builder default: resources/app (or app.asar — see build config)
    return path.join(process.resourcesPath, "app");
  }
  return path.join(__dirname, "..");
}

/** Directory containing the standalone server.js. */
function getStandaloneDir() {
  const root = getProjectRoot();
  const candidates = [
    path.join(root, ".next", "standalone"),
    path.join(root, ".next", "standalone", "ToolQube"), // nested when tracing root differs
    path.join(root, ".next", "standalone", "PDFNOVA"), // legacy nested name from previous project folder
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "server.js"))) return dir;
  }
  return candidates[0];
}

/* ------------------------------------------------------------------ */
/* Standalone asset fix-up                                             */
/*                                                                     */
/* `next build` with output:"standalone" does NOT copy public/ or      */
/* .next/static into .next/standalone — the standalone server expects  */
/* them alongside server.js. Copy them if missing so packaged builds   */
/* serve all assets correctly.                                         */
/* ------------------------------------------------------------------ */

function ensureStandaloneAssets(standaloneDir, projectRoot) {
  const copies = [
    { from: path.join(projectRoot, "public"), to: path.join(standaloneDir, "public") },
    {
      from: path.join(projectRoot, ".next", "static"),
      to: path.join(standaloneDir, ".next", "static"),
    },
  ];
  for (const { from, to } of copies) {
    if (!fs.existsSync(from)) continue;
    if (fs.existsSync(to)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.cpSync(from, to, { recursive: true });
    console.log(`[toolqube] copied assets: ${from} -> ${to}`);
  }
}

/* ------------------------------------------------------------------ */
/* Next.js standalone server                                           */
/* ------------------------------------------------------------------ */

function startNextServer() {
  return new Promise((resolve, reject) => {
    if (nextServer) return resolve(); // guard against duplicate launches

    const projectRoot = getProjectRoot();
    const standaloneDir = getStandaloneDir();
    const serverEntry = path.join(standaloneDir, "server.js");

    if (!fs.existsSync(serverEntry)) {
      return reject(
        new Error(
          `Standalone server not found at ${serverEntry}. ` +
            `Run "npm run build" first (output: "standalone" is required).`
        )
      );
    }

    ensureStandaloneAssets(standaloneDir, projectRoot);

    console.log(`[toolqube] starting standalone server: ${serverEntry}`);

    // ELECTRON_RUN_AS_NODE makes the Electron binary behave as plain Node,
    // so no system Node.js installation is required at runtime.
    nextServer = spawn(process.execPath, [serverEntry], {
      cwd: standaloneDir,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        HOSTNAME,
        PORT: String(PORT),
        NODE_ENV: "production",
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    nextServer.stdout.on("data", (d) =>
      process.stdout.write(`[next] ${d}`)
    );
    nextServer.stderr.on("data", (d) =>
      process.stderr.write(`[next:err] ${d}`)
    );

    nextServer.on("error", (err) => {
      nextServer = null;
      reject(err);
    });

    // The server can exit early (e.g. port already in use by a stale
    // process). Treat that as a startup failure rather than hanging.
    nextServer.on("exit", (code) => {
      if (!quitting && code !== 0 && code !== null) {
        console.error(`[toolqube] standalone server exited early (code ${code})`);
      }
      nextServer = null;
    });

    waitForServer(APP_URL, STARTUP_TIMEOUT_MS)
      .then(resolve)
      .catch(reject);
  });
}

function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) return resolve();
        retry();
      });
      req.on("error", retry);
      req.setTimeout(2000, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() > deadline) {
        return reject(new Error(`Timed out waiting for ${url}`));
      }
      setTimeout(attempt, 400);
    };
    attempt();
  });
}

/* ------------------------------------------------------------------ */
/* Window lifecycle                                                    */
/* ------------------------------------------------------------------ */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    title: "ToolQube",
    backgroundColor: "#ffffff",
    show: false, // reveal only after content is ready
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.webContents.on("did-fail-load", (_e, code, desc, url) => {
    console.error(`[toolqube] did-fail-load ${code} ${desc} (${url})`);
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.loadURL(APP_URL).catch((err) => {
    console.error("[toolqube] loadURL failed:", err);
  });
}

/* ------------------------------------------------------------------ */
/* App lifecycle                                                       */
/* ------------------------------------------------------------------ */

app.whenReady().then(async () => {
  try {
    await startNextServer();
    createWindow();
  } catch (err) {
    console.error("[toolqube] startup failed:", err);
    dialog.showErrorBox(
      "ToolQube failed to start",
      `${err instanceof Error ? err.message : String(err)}\n\n` +
        `Make sure the app was built correctly (npm run build).`
    );
    app.quit();
  }
});

app.on("window-all-closed", () => {
  // Windows/Linux: quit when all windows are closed (standard desktop behavior).
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  // macOS: re-create the window when the dock icon is clicked.
  if (BrowserWindow.getAllWindows().length === 0) {
    if (nextServer) createWindow();
    else app.whenReady().then(() => startNextServer().then(createWindow));
  }
});

app.on("before-quit", () => {
  quitting = true;
});

app.on("will-quit", () => {
  if (nextServer && !nextServer.killed) {
    nextServer.kill();
    nextServer = null;
  }
});
