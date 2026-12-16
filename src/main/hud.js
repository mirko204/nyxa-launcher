require('electron').ipcRenderer.on('hud', (_e, text) => {
  document.body.textContent = text;
});
