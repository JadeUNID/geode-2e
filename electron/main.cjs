const { app, BrowserWindow, shell, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const https = require("https");
const http = require("http");

function downloadFileWithRedirects(urlStr, destPath, onProgress, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) {
      reject(new Error("Too many redirects while downloading update."));
      return;
    }
    const client = urlStr.startsWith("https:") ? https : http;
    const req = client.get(
      urlStr,
      { headers: { "User-Agent": "FF2E-Character-Builder-Updater" } },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          res.resume();
          resolve(
            downloadFileWithRedirects(
              res.headers.location,
              destPath,
              onProgress,
              redirects + 1
            )
          );
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Download failed with status ${res.statusCode}`));
          return;
        }
        const totalBytes = Number(res.headers["content-length"]) || 0;
        let receivedBytes = 0;
        const fileStream = fs.createWriteStream(destPath);
        res.on("data", (chunk) => {
          receivedBytes += chunk.length;
          if (typeof onProgress === "function") {
            const percent =
              totalBytes > 0
                ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100))
                : null;
            onProgress({ receivedBytes, totalBytes, percent });
          }
        });
        res.pipe(fileStream);
        fileStream.on("finish", () => {
          fileStream.close(() => resolve(destPath));
        });
        fileStream.on("error", (err) => {
          fs.unlink(destPath, () => {});
          reject(err);
        });
      }
    );
    req.on("error", reject);
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    title: "FF2E Character Builder",
    backgroundColor: "#020617",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // Open external links in the user's default web browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
}

ipcMain.handle("ff2e:open-external", async (_event, url) => {
  if (typeof url === "string" && (url.startsWith("https://") || url.startsWith("http://"))) {
    await shell.openExternal(url);
    return { ok: true };
  }
  return { ok: false };
});

ipcMain.handle("ff2e:download-and-launch", async (event, { url, fileName }) => {
  if (typeof url !== "string" || !url.startsWith("https://")) {
    return { ok: false, error: "Invalid update URL." };
  }
  const safeName = String(fileName || "FF2E-Builder-Update").replace(/[^a-zA-Z0-9._-]/g, "_");
  const updatesDir = path.join(os.tmpdir(), "ff2e-builder-updates");
  fs.mkdirSync(updatesDir, { recursive: true });
  const destPath = path.join(updatesDir, safeName);

  try {
    await downloadFileWithRedirects(url, destPath, (progress) => {
      event.sender.send("ff2e:download-progress", progress);
    });
    if (process.platform === "linux" && safeName.toLowerCase().endsWith(".appimage")) {
      fs.chmodSync(destPath, 0o755);
    }
    const openErr = await shell.openPath(destPath);
    if (openErr) {
      shell.showItemInFolder(destPath);
      return { ok: true, path: destPath, revealedInFolder: true };
    }
    return { ok: true, path: destPath, launched: true };
  } catch (err) {
    return { ok: false, error: err?.message || "Failed to download update." };
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
