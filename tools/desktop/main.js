'use strict';
// Moa Adventure para PC (Electron): abre o jogo offline (moa.html) numa janela isolada.
// Segurança: página sem Node, sandbox, sem navegar para fora, sem novas janelas, permissões negadas (exceto tela cheia).
const { app, BrowserWindow, Menu, session } = require('electron');
const path = require('path');

app.setName('Moa Adventure');
if (!app.requestSingleInstanceLock()) app.quit();

function create() {
  const win = new BrowserWindow({
    width: 1280, height: 760, minWidth: 480, minHeight: 360, show: false,
    backgroundColor: '#0d0b1f', title: 'Moa Adventure', autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
      spellcheck: false, devTools: !app.isPackaged || process.argv.includes('--dev') },
  });
  const page = path.join(__dirname, 'moa.html');
  win.loadFile(page);
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (url !== 'file://' + page.replace(/\\/g, '/')) e.preventDefault(); });
  win.webContents.on('before-input-event', (e, input) => { // F11 = tela cheia
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
}

app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on('web-contents-created', (_, wc) => wc.on('will-attach-webview', (e) => e.preventDefault()));
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'fullscreen'));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => perm === 'fullscreen');
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|blob|devtools|chrome-extension):/.test(d.url) })); // nada de internet
  create();
});
app.on('window-all-closed', () => app.quit());
