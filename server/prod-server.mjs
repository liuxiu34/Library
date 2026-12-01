import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { handleVaultRequest } from './local-vault.mjs';
import { attachReadingRoomWs } from './ws-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');
const port = Number(process.env.PORT || 4173);
const relayOnly = process.env.ONLINE_RELAY_ONLY === '1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.vrm': 'model/gltf-binary',
  '.glb': 'model/gltf-binary',
  '.gz': 'application/octet-stream',
  '.bin': 'application/octet-stream'
};

const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.css',
  '.json',
  '.svg',
  '.vrm',
  '.glb',
  '.bin'
]);

const staticAssetCache = new Map();

function readCachedAsset(filePath) {
  const stat = fs.statSync(filePath);
  const existing = staticAssetCache.get(filePath);
  if (existing && existing.mtimeMs === stat.mtimeMs) {
    return existing;
  }
  const raw = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const gzip = COMPRESSIBLE_EXTS.has(ext) ? zlib.gzipSync(raw, { level: 6 }) : null;
  const entry = { mtimeMs: stat.mtimeMs, raw, gzip, ext };
  staticAssetCache.set(filePath, entry);
  return entry;
}

export function startReadingRoomServer(options = {}) {
  const listenPort = options.port ?? port;
  const host = options.host ?? '0.0.0.0';
  const isRelayOnly = options.relayOnly ?? relayOnly;

  const server = http.createServer(async (req, res) => {
    if (!isRelayOnly && (await handleVaultRequest(req, res))) {
      return;
    }

    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath.startsWith('/api/vault')) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Online relay server holds no local vault data' }));
      return;
    }

    const safePath = path
      .normalize(reqPath === '/' ? '/index.html' : reqPath)
      .replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(distDir, safePath);

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }

    const asset = readCachedAsset(filePath);
    const mime = MIME_TYPES[asset.ext] || 'application/octet-stream';
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    const isImmutableModel = asset.ext === '.vrm' || asset.ext === '.glb' || reqPath.startsWith('/assets/');
    const cacheControl =
      asset.ext === '.html'
        ? 'no-cache'
        : isImmutableModel
          ? 'public, max-age=86400'
          : 'public, max-age=3600';

    if (asset.gzip && acceptEnc.includes('gzip')) {
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Encoding': 'gzip',
        'Content-Length': asset.gzip.byteLength,
        'Cache-Control': cacheControl,
        Vary: 'Accept-Encoding'
      });
      res.end(asset.gzip);
    } else {
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': asset.raw.byteLength,
        'Cache-Control': cacheControl
      });
      res.end(asset.raw);
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws' });
  attachReadingRoomWs(wss);

  return new Promise((resolve) => {
    server.listen(listenPort, host, () => {
      const actualPort = server.address()?.port ?? listenPort;
      console.log(
        `[ReadingRoom Server] http://127.0.0.1:${actualPort} (mode=${isRelayOnly ? 'online-web-relay' : 'local-client+ws'})`
      );
      resolve({ server, wss, port: actualPort });
    });
  });
}

const entryPath = process.argv[1] ? process.argv[1].replace(/\\/g, '/') : '';
const isDirect =
  Boolean(entryPath) &&
  (import.meta.url === `file://${entryPath}` || entryPath.endsWith('prod-server.mjs'));

if (isDirect) {
  void startReadingRoomServer();
}
