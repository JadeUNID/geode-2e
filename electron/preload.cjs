const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ff2eUpdater", {
  isElectron: true,
  platform: process.platform,
  openExternal: (url) => ipcRenderer.invoke("ff2e:open-external", url),
  downloadAndLaunchAsset: (payload) =>
    ipcRenderer.invoke("ff2e:download-and-launch", payload),
  onDownloadProgress: (callback) => {
    const handler = (_event, data) => callback?.(data);
    ipcRenderer.on("ff2e:download-progress", handler);
    return () => ipcRenderer.removeListener("ff2e:download-progress", handler);
  }
});
