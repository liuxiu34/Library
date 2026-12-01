import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const outputRoot = path.join(rootDir, '.cloudflare', 'output', 'v0');
const workerDir = path.join(outputRoot, 'workers', 'default');
const assetsDir = path.join(workerDir, 'assets');

const workerName = process.env.CF_WORKER_NAME || 'reading-room';
const accountId = process.env.CF_ACCOUNT_ID || '6b169443d99ed625375d4eea57b0565a';
const customDomain = process.env.CF_CUSTOM_DOMAIN || '';

async function main() {
  try {
    await fs.access(path.join(distDir, 'index.html'));
  } catch {
    throw new Error('dist/index.html not found. Run "npm run build" before "npm run cf:prepare".');
  }

  await fs.rm(path.join(rootDir, '.cloudflare', 'output'), { recursive: true, force: true });
  await fs.mkdir(assetsDir, { recursive: true });
  await fs.cp(distDir, assetsDir, { recursive: true, force: true });

  const rootConfig = {
    accountId,
    buildContext: {
      isPreview: false
    }
  };

  const workerConfig = {
    name: workerName,
    compatibilityDate: '2026-11-28',
    workersDev: true,
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: 'none'
    },
    ...(customDomain ? { domains: [customDomain] } : {})
  };

  await fs.writeFile(path.join(outputRoot, 'config.json'), JSON.stringify(rootConfig));
  await fs.writeFile(path.join(workerDir, 'worker.config.json'), JSON.stringify(workerConfig));

  console.log(
    `Prepared Cloudflare Workers Static Assets bundle in .cloudflare/output/v0 (worker="${workerName}").`
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
