import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_VAULT_DIR = path.resolve(
  process.env.READING_VAULT_DIR || path.resolve(__dirname, '../local-vault')
);

function safeId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function ensureVaultDirs(vaultDir) {
  fs.mkdirSync(path.join(vaultDir, 'books'), { recursive: true });
  fs.mkdirSync(path.join(vaultDir, 'notes'), { recursive: true });
  fs.mkdirSync(path.join(vaultDir, 'progress'), { recursive: true });
}

function readJsonBody(req, maxBytes = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function readBinaryBody(req, maxBytes = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Binary payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function extFromMime(mime) {
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('png')) return 'png';
  if (mime.includes('gif')) return 'gif';
  return 'bin';
}

export async function handleVaultRequest(req, res, vaultDir = DEFAULT_VAULT_DIR) {
  const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
  const pathname = urlObj.pathname;
  if (!pathname.startsWith('/api/vault')) return false;

  ensureVaultDirs(vaultDir);
  const subPath = pathname.slice('/api/vault'.length) || '/';
  const method = (req.method || 'GET').toUpperCase();

  try {
    // 1. Health & vault info
    if (method === 'GET' && subPath === '/ping') {
      sendJson(res, 200, {
        ok: true,
        backend: 'local-disk',
        vaultDir
      });
      return true;
    }

    // 2. Profile read/write
    if (subPath === '/profile') {
      const profilePath = path.join(vaultDir, 'profile.json');
      if (method === 'GET') {
        if (!fs.existsSync(profilePath)) {
          sendJson(res, 200, { profile: null });
          return true;
        }
        const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
        sendJson(res, 200, { profile });
        return true;
      }
      if (method === 'PUT') {
        const body = await readJsonBody(req);
        fs.writeFileSync(profilePath, JSON.stringify(body, null, 2), 'utf8');
        sendJson(res, 200, { ok: true });
        return true;
      }
    }

    // 3. List all books metadata
    if (method === 'GET' && subPath === '/books') {
      const booksRoot = path.join(vaultDir, 'books');
      const dirs = fs.readdirSync(booksRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
      const books = [];
      for (const dir of dirs) {
        const metaPath = path.join(booksRoot, dir.name, 'meta.json');
        if (!fs.existsSync(metaPath)) continue;
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
          books.push(meta);
        } catch {
          // skip corrupt metadata
        }
      }
      books.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      sendJson(res, 200, { books });
      return true;
    }

    // 4. Create or update book metadata
    if (method === 'POST' && subPath === '/books') {
      const body = await readJsonBody(req);
      const id = safeId(body.id);
      if (!id) {
        sendJson(res, 400, { error: 'Invalid book id' });
        return true;
      }
      const bookDir = path.join(vaultDir, 'books', id);
      fs.mkdirSync(path.join(bookDir, 'wallpapers'), { recursive: true });
      const metaPath = path.join(bookDir, 'meta.json');
      fs.writeFileSync(metaPath, JSON.stringify(body, null, 2), 'utf8');
      sendJson(res, 200, { ok: true, id });
      return true;
    }

    // 5. Wallpaper upload / download: /books/:bookId/wallpapers/:wpId
    const wpMatch = subPath.match(/^\/books\/([^/]+)\/wallpapers\/([^/]+)$/);
    if (wpMatch) {
      const bookId = safeId(wpMatch[1]);
      const wpId = safeId(wpMatch[2]);
      if (!bookId || !wpId) {
        sendJson(res, 400, { error: 'Invalid id' });
        return true;
      }
      const wpDir = path.join(vaultDir, 'books', bookId, 'wallpapers');
      fs.mkdirSync(wpDir, { recursive: true });

      if (method === 'PUT') {
        const mime = String(req.headers['content-type'] || 'image/webp');
        const ext = extFromMime(mime);
        const buf = await readBinaryBody(req);
        const filePath = path.join(wpDir, `${wpId}.${ext}`);
        fs.writeFileSync(filePath, buf);
        sendJson(res, 200, { ok: true, sizeBytes: buf.length, fileName: `${wpId}.${ext}` });
        return true;
      }

      if (method === 'GET') {
        const files = fs.readdirSync(wpDir);
        const found = files.find((f) => f === wpId || f.startsWith(`${wpId}.`));
        if (!found) {
          res.writeHead(404);
          res.end('Not found');
          return true;
        }
        const fullPath = path.join(wpDir, found);
        const ext = path.extname(found).toLowerCase();
        const mime =
          ext === '.webp'
            ? 'image/webp'
            : ext === '.png'
              ? 'image/png'
              : ext === '.jpg' || ext === '.jpeg'
                ? 'image/jpeg'
                : 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': mime,
          'Cache-Control': 'public, max-age=31536000'
        });
        fs.createReadStream(fullPath).pipe(res);
        return true;
      }
    }

    // 6. Delete a book: /books/:bookId
    const bookDelMatch = subPath.match(/^\/books\/([^/]+)$/);
    if (method === 'DELETE' && bookDelMatch) {
      const bookId = safeId(bookDelMatch[1]);
      const bookDir = path.join(vaultDir, 'books', bookId);
      if (fs.existsSync(bookDir)) {
        fs.rmSync(bookDir, { recursive: true, force: true });
      }
      sendJson(res, 200, { ok: true });
      return true;
    }

    // 7. Reading Progress
    if (method === 'GET' && subPath === '/progress') {
      const progDir = path.join(vaultDir, 'progress');
      const items = {};
      for (const file of fs.readdirSync(progDir)) {
        if (!file.endsWith('.json')) continue;
        try {
          const parsed = JSON.parse(fs.readFileSync(path.join(progDir, file), 'utf8'));
          if (parsed?.bookId) items[parsed.bookId] = parsed;
        } catch {
          // ignore
        }
      }
      sendJson(res, 200, { progress: items });
      return true;
    }

    const progMatch = subPath.match(/^\/progress\/([^/]+)$/);
    if (method === 'PUT' && progMatch) {
      const bookId = safeId(progMatch[1]);
      const body = await readJsonBody(req);
      const progPath = path.join(vaultDir, 'progress', `${bookId}.json`);
      fs.writeFileSync(progPath, JSON.stringify(body, null, 2), 'utf8');
      sendJson(res, 200, { ok: true });
      return true;
    }

    // 8. Reading Notes: /notes/:bookId
    const notesMatch = subPath.match(/^\/notes\/([^/]+)$/);
    if (notesMatch) {
      const bookId = safeId(notesMatch[1]);
      const notesPath = path.join(vaultDir, 'notes', `${bookId}.json`);
      if (method === 'GET') {
        if (!fs.existsSync(notesPath)) {
          sendJson(res, 200, { notes: [] });
          return true;
        }
        const notes = JSON.parse(fs.readFileSync(notesPath, 'utf8'));
        sendJson(res, 200, { notes: Array.isArray(notes) ? notes : [] });
        return true;
      }
      if (method === 'PUT') {
        const body = await readJsonBody(req);
        fs.writeFileSync(notesPath, JSON.stringify(body.notes || [], null, 2), 'utf8');
        sendJson(res, 200, { ok: true });
        return true;
      }
    }

    sendJson(res, 404, { error: 'Unknown vault endpoint' });
    return true;
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : 'Vault error' });
    return true;
  }
}
