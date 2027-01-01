const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('node:path');
const {randomUUID}=require('node:crypto');
const {makeLog,errorInfo,sanitizeClient,ref}=require('./safe-log.cjs');
const log=makeLog(path.join(process.env.LOCALAPPDATA||app.getPath('userData'),'Fofuxos','logs'),'pdv',app.getVersion());
process.on('uncaughtExceptionMonitor',e=>log('fatal',errorInfo(e)));
ipcMain.on('pdv:diagnostic',(_event,payload)=>{const safe=sanitizeClient(payload);if(safe)log('client_error',safe);});


const isDev = !app.isPackaged;
const apiBase = ((isDev && process.env.PDV_API_URL) || 'http://127.0.0.1:3001/api').replace(/\/$/, '');
const server = new URL(apiBase);
if (!['http:', 'https:'].includes(server.protocol) ||
    (server.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(server.hostname))) {
  throw new Error('PDV_API_URL precisa ser HTTPS ou HTTP local (localhost).');
}

let cookies = new Map();

// Rotas autorizadas no aplicativo Desktop. Não libera outras rotas da API.
// O prefixo /api já está incluído em apiBase, então as rotas começam em /auth, /pos ou /bath.
const allowed = [
  { pattern: /^\/auth\/pos-operators$/, methods: ['GET'] },
  { pattern: /^\/auth\/login$/, methods: ['POST'] },
  { pattern: /^\/auth\/me$/, methods: ['GET'] },
  { pattern: /^\/auth\/logout$/, methods: ['POST'] },
  { pattern: /^\/pos\/cash\/(open|withdrawal|supply|close)$/, methods: ['POST'] },
  { pattern: /^\/pos\/cash\/(current|history|current-report|closing-check)$/, methods: ['GET'] },
  { pattern: /^\/pos\/cash\/closed-report\/[0-9a-f-]{36}$/i, methods: ['GET'] },
  { pattern: /^\/pos\/attendance-groups$/, methods: ['GET'] },
  { pattern: /^\/pos\/sales\/products$/, methods: ['GET'] },
  { pattern: /^\/pos\/sales\/[0-9a-f-]{36}$/i, methods: ['GET'] },
  { pattern: /^\/pos\/sales\/[0-9a-f-]{36}\/cancel$/i, methods: ['POST'] },
  { pattern: /^\/pos\/sales$/, methods: ['GET', 'POST'] },

  // Central de Banho e Tosa — Etapa 20.13
  { pattern: /^\/bath\/board$/, methods: ['GET'] },
  { pattern: /^\/bath\/service-options$/, methods: ['GET'] },
  { pattern: /^\/bath\/ready$/, methods: ['GET'] },
  { pattern: /^\/bath\/bays\/configure$/, methods: ['POST'] },
  { pattern: /^\/bath\/pets$/, methods: ['GET'] },
  { pattern: /^\/bath\/intake\/customers$/, methods: ['GET','POST'] },
  { pattern: /^\/bath\/intake\/customers\/[0-9a-f-]{36}\/pets$/i, methods: ['POST'] },
  { pattern: /^\/bath\/products$/, methods: ['GET'] },
  { pattern: /^\/bath\/visits$/, methods: ['POST'] },
  { pattern: /^\/bath\/visits\/[0-9a-f-]{36}\/price$/i, methods: ['POST'] },
  { pattern: /^\/bath\/visits\/[0-9a-f-]{36}\/status$/i, methods: ['POST'] },
  { pattern: /^\/bath\/visits\/[0-9a-f-]{36}\/transfer-bay$/i, methods: ['POST'] },
  { pattern: /^\/bath\/visits\/[0-9a-f-]{36}\/fulfillment$/i, methods: ['POST'] },
  { pattern: /^\/bath\/visits\/[0-9a-f-]{36}\/consumption$/i, methods: ['POST'] },
  { pattern: /^\/bath\/report$/, methods: ['GET'] },
  // Entregas: preparação, saída, confirmação física e cobrança pelo PDV.
  { pattern: /^\/bath\/deliveries$/, methods: ['GET','POST'] },
  { pattern: /^\/bath\/deliveries\/[0-9a-f-]{36}\/(dispatch|confirm|update)$/i, methods: ['POST'] },
];

function updateCookies(response) {
  const values = response.headers.getSetCookie?.() || [];
  for (const line of values) {
    const first = line.split(';')[0];
    const idx = first.indexOf('=');
    if (idx <= 0) continue;
    const key = first.slice(0, idx);
    const value = first.slice(idx + 1);
    if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(line) || !value) cookies.delete(key);
    else cookies.set(key, value);
  }
}

function authorizedPath(raw, method) {
  if (typeof raw !== 'string' || raw.length > 500) throw new Error('Rota inválida.');
  const url = new URL(raw, 'http://pdv.local');
  const match = allowed.find(({ pattern }) => pattern.test(url.pathname));
  if (url.origin !== 'http://pdv.local' || !match) {
    throw new Error('Operação não permitida no PDV.');
  }
  if (!match.methods.includes(method)) {
    throw new Error('Método não permitido para esta operação.');
  }
  return url.pathname + url.search;
}

async function requestApi({ method, route, body }) {
  if (!['GET', 'POST'].includes(method)) throw new Error('Método não permitido.');
  const safePath = authorizedPath(route, method);
  if (body !== undefined && JSON.stringify(body).length > 120000) {
    throw new Error('Requisição muito grande.');
  }
  try {
    const response = await fetch(apiBase + safePath, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookies.size ? { Cookie: Array.from(cookies).map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20000),
    });
    updateCookies(response);
    if(!response.ok)log('api_http',{ref:ref(response.headers.get('X-Fofuxos-Request-ID')),status:response.status,method,route:safePath.split('?')[0].replace(/[0-9a-f-]{36}/ig,':id')});
    const raw = await response.text();
    let data;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = { message: raw.slice(0, 500) };
    }
    if (safePath.startsWith('/auth/logout')) cookies.clear();
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    const id=randomUUID();log('api_network',{ref:id,method,route:safePath.split('?')[0].replace(/[0-9a-f-]{36}/ig,':id'),...errorInfo(error)});
    return {
      ok: false,
      status: 0,
      data: { message: `Não foi possível acessar a API. Referência: ${id}.` },
    };
  }
}

ipcMain.handle('pdv:request', (_event, payload) => requestApi(payload));
ipcMain.handle('pdv:config', () => ({ apiBase, version: app.getVersion() }));
ipcMain.handle('pdv:clearSession', () => { cookies.clear(); return true; });

// A janela é controlada somente pelo renderer deste BrowserWindow.
ipcMain.handle('pdv:windowMode', (event, mode) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return false;
  if (mode === 'pdv') {
    win.maximize();
    return true;
  }
  if (mode === 'login') {
    if (win.isFullScreen()) win.setFullScreen(false);
    if (win.isMaximized()) win.unmaximize();
    win.setSize(1220, 800);
    win.center();
    return true;
  }
  return false;
});

ipcMain.handle('pdv:quit', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return false;
  // O botão Sair só é apresentado na tela de login.
  win.close();
  return true;
});

function createWindow() {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    width: 1220,
    height: 800,
    minWidth: 900,
    minHeight: 640,
    title: 'Fofuxos PDV',
    icon: path.join(__dirname, '..', 'assets', 'fofuxos.ico'),
    backgroundColor: '#f6f7fa',
    show: false,
    autoHideMenuBar: true,
    frame: true,
    fullscreen: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  win.once('ready-to-show', () => {
    // Login no tamanho normal. Somente o PDV autenticado fica maximizado.
    win.center();
    win.show();
  });
  win.webContents.on('render-process-gone',(_event,details)=>log('renderer_gone',{reason:details.reason,exitCode:details.exitCode}));
  win.webContents.on('did-fail-load',(_event,errorCode)=>log('load_failed',{errorCode}));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  if (isDev) win.loadURL('http://127.0.0.1:5180');
  else win.loadFile(path.join(__dirname, '../dist/index.html'));
}

app.whenReady().then(() => {
  log('pdv_started');
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
