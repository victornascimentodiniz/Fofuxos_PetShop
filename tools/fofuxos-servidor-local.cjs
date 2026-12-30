'use strict';
/*
 * Fofuxos Gestão — inicializador local de TESTE (não é serviço Windows).
 * Usa apenas módulos nativos do Node.js. Não instala software nem altera dados.
 * API NestJS de produção: http://127.0.0.1:3001/api
 * Gerencial Web compilado: http://localhost:5173
 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const apiDir = path.join(root, 'api');
const webDir = path.join(root, 'web', 'dist');
const port = 5173;
const host = '127.0.0.1';
const isCheck = process.argv.includes('--check');

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
};

function checkFiles() {
  let ok = true;
  const files = [
    [path.join(apiDir, 'dist', 'main.js'), 'API compilada: api/dist/main.js'],
    [path.join(webDir, 'index.html'), 'Gerencial Web: web/dist/index.html'],
    [path.join(apiDir, 'node_modules'), 'Dependências de execução da API: api/node_modules'],
  ];
  console.log('\nFOFUXOS — Verificação local de produção\n');
  for (const [file, desc] of files) {
    const exists = fs.existsSync(file);
    console.log(`${exists ? '[OK]  ' : '[ERRO]'} ${desc}`);
    if (!exists) ok = false;
  }
  const envFile = path.join(apiDir, '.env');
  if (fs.existsSync(envFile)) {
    // Consulta somente duas configurações de endereço; nunca exibe senhas ou tokens.
    const content = fs.readFileSync(envFile, 'utf8');
    const lines = content.split(/\r?\n/);
    function value(name) {
      const line = lines.find(s => new RegExp('^\\s*' + name + '\\s*=').test(s));
      return line ? line.replace(/^.*?=/, '').trim().replace(/^['"]|['"]$/g, '') : null;
    }
    const frontend = value('FRONTEND_URL');
    const apiPort = value('PORT');
    if (frontend && frontend !== 'http://localhost:5173') {
      console.log('[AVISO] FRONTEND_URL diferente de http://localhost:5173. Confira o CORS da API.');
    }
    if (apiPort && apiPort !== '3001') {
      console.log('[AVISO] PORT da API diferente de 3001. Confira URL do Web/PDV.');
    }
  } else {
    console.log('[AVISO] api/.env não encontrado. Verifique as variáveis necessárias da API.');
  }
  console.log('\nEste teste depende de Node.js e PostgreSQL já instalados no seu PC de desenvolvimento.');
  if (!ok) console.log('Compile api e web antes de iniciar.\n');
  return ok;
}

if (!checkFiles()) process.exit(1);
if (isCheck) process.exit(0);

let stopping = false;
let child = null;
let server = null;
function shutdown(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  console.log('\nEncerrando servidor local Fofuxos...');
  server?.close();
  if (child && child.exitCode === null) child.kill();
  setTimeout(() => process.exit(exitCode), 900).unref();
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

function webHandler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }
  let url;
  let pathname;
  try {
    url = new URL(req.url, 'http://localhost');
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end('Requisição inválida');
    return;
  }
  if (pathname.includes('\\') || pathname.includes('\0') || /(^|\/)\./.test(pathname)) {
    res.writeHead(403);
    res.end('Acesso negado');
    return;
  }
  if (pathname === '/__fofuxos/health') {
    const payload = Buffer.from(JSON.stringify({ status: 'ok', service: 'fofuxos-web-local' }));
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': payload.length });
    res.end(req.method === 'HEAD' ? undefined : payload);
    return;
  }
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    res.writeHead(404);
    res.end('API disponível na porta 3001');
    return;
  }
  const relative = pathname.replace(/^\/+/, '') || 'index.html';
  let file = path.resolve(webDir, relative);
  if (file !== webDir && !file.startsWith(webDir + path.sep)) {
    res.writeHead(403);
    res.end('Acesso negado');
    return;
  }
  try {
    const stat = fs.statSync(file);
    if (stat.isDirectory()) file = path.join(file, 'index.html');
  } catch {
    // Uma rota React como /relatorios deve carregar index.html.
    // Arquivos ausentes (.js, .css, etc.) devem retornar 404, não HTML.
    if (path.extname(relative) || pathname.startsWith('/assets/')) {
      res.writeHead(404);
      res.end('Arquivo não encontrado');
      return;
    }
    file = path.join(webDir, 'index.html');
  }
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) throw new Error('Not a file');
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': mime[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': path.basename(file) === 'index.html' ? 'no-store' : 'public, max-age=3600',
    });
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404);
    res.end('Arquivo não encontrado');
  }
}

server = http.createServer(webHandler);
server.on('error', error => {
  if (error.code === 'EADDRINUSE') console.error(`\n[ERRO] A porta ${port} já está ocupada. Feche o Vite/Preview anterior.`);
  else console.error('[ERRO] Servidor web:', error.message);
  shutdown(1);
});
server.listen(port, host, () => {
  console.log(`\n[OK] Gerencial Web de produção: http://localhost:${port}`);
  console.log('[INFO] API de produção será iniciada na porta configurada (esperada: 3001).');
  console.log('[INFO] Mantenha esta janela aberta durante o teste. Ctrl+C para encerrar.\n');
  child = spawn(process.execPath, [path.join(apiDir, 'dist', 'main.js')], {
    cwd: apiDir,
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, NODE_ENV: 'production' },
  });
  child.on('error', error => {
    console.error('[ERRO] Não foi possível iniciar API:', error.message);
    shutdown(1);
  });
  child.on('exit', (code, signal) => {
    if (stopping) return;
    console.error(`[ERRO] API foi encerrada (código: ${code}; sinal: ${signal}).`);
    console.error('Confira o terminal acima. Se a porta 3001 estiver ocupada, feche a API anterior.');
    shutdown(1);
  });
});
