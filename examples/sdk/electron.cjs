// electron examples/sdk/electron.cjs ./gravity-ui
const {app, BrowserWindow, protocol, session} = require('electron');
const {join, resolve} = require('node:path');
const {readFile} = require('node:fs/promises');

if (!process.argv[2]) throw new Error('Supply the staged directory');
const root = resolve(process.argv[2]);
const origin = 'gravityapp://local';
const entry = origin + '/examples/sdk/index.html';
protocol.registerSchemesAsPrivileged([
  {scheme: 'gravityapp', privileges: {standard: true, secure: true, supportFetchAPI: true}}
]);

let win;
app.whenReady().then(async () => {
  protocol.handle('gravityapp', async request => {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.host !== 'local' ||
        !/^\/(?:examples\/sdk\/(?:index\.html|style\.css|main\.js)|sdk\/index\.js|lib\/[a-z0-9-]+\.js)$/.test(url.pathname)) {
      return new Response(null, {status:403});
    }
    const mime = url.pathname.endsWith('.html') ? 'text/html' :
      url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript';
    try {
      return new Response(await readFile(join(root,url.pathname)), {
        headers:{'Content-Type':mime + '; charset=utf-8','X-Content-Type-Options':'nosniff'}
      });
    } catch { return new Response(null, {status:404}); }
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  win = new BrowserWindow({width:840, height:560, webPreferences:{
    sandbox:true, contextIsolation:true, nodeIntegration:false
  }});
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  win.webContents.on('will-navigate', event => event.preventDefault());
  await win.loadURL(entry);
}).catch(error => { console.error(error); app.quit(); });
app.on('window-all-closed', () => app.quit());
