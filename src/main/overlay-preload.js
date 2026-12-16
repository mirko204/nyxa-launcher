const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('panel', (action, arg) => ipcRenderer.invoke('overlay:run', action, arg));
