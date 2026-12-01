import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';

const wsProc = spawn(process.execPath, ['server/ws-server.mjs'], {
  stdio: 'inherit'
});

const viteBin = isWin ? 'npx.cmd' : 'npx';
const viteProc = spawn(viteBin, ['vite'], {
  stdio: 'inherit',
  shell: isWin
});

function shutdown() {
  wsProc.kill();
  viteProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
viteProc.on('exit', (code) => {
  wsProc.kill();
  process.exit(code ?? 0);
});
