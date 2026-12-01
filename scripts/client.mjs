import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startReadingRoomServer } from '../server/prod-server.mjs';
import { DEFAULT_VAULT_DIR } from '../server/local-vault.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distIndex = path.join(rootDir, 'dist', 'index.html');

// Ensure frontend bundle exists before starting local desktop client
if (!fs.existsSync(distIndex)) {
  console.log('[Local Client] 首次启动，正在打包前端资源...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  execFileSync(npmCmd, ['run', 'build'], { cwd: rootDir, stdio: 'inherit', shell: process.platform === 'win32' });
}

const port = Number(process.env.CLIENT_PORT || 4173);
const { server, port: actualPort } = await startReadingRoomServer({
  port,
  host: '127.0.0.1',
  relayOnly: false
});

const appUrl = `http://127.0.0.1:${actualPort}/?mode=client`;
console.log(`[Local Client] 本地硬盘书库路径: ${DEFAULT_VAULT_DIR}`);
console.log(`[Local Client] 客户端入口地址: ${appUrl}`);

function findWindowsAppBrowser() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

if (process.platform === 'win32') {
  const browserExe = findWindowsAppBrowser();
  if (browserExe) {
    const appProfileDir = path.join(DEFAULT_VAULT_DIR, '.desktop-window');
    fs.mkdirSync(appProfileDir, { recursive: true });
    console.log(`[Local Client] 正在拉起独立桌面窗口 (${path.basename(browserExe)})...`);
    const child = spawn(
      browserExe,
      [
        `--app=${appUrl}`,
        `--user-data-dir=${appProfileDir}`,
        '--window-size=1420,900',
        '--no-first-run'
      ],
      { detached: false, stdio: 'ignore' }
    );
    child.on('exit', () => {
      console.log('[Local Client] 桌面窗口已关闭，正在保存并退出本地服务...');
      server.close();
      process.exit(0);
    });
  } else {
    console.log('[Local Client] 未找到 Edge/Chrome，请手动在浏览器访问:', appUrl);
  }
}
