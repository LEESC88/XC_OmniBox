const fs = require('fs');
const net = require('net');
const { spawn } = require('child_process');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const mode = process.argv[2] === 'frontend' ? 'frontend' : 'electron';
const BASE_PORT = 3000;

/**
 * 检测端口是否真正空闲可用
 */
function isPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net
      .createServer()
      .once('error', () => resolve(false))
      .once('listening', () => {
        tester.close(() => resolve(true));
      })
      .listen(port, '0.0.0.0');
  });
}

async function findAvailablePort(startPort) {
  for (let p = startPort; p < startPort + 50; p++) {
    // eslint-disable-next-line no-await-in-loop
    const ok = await isPortAvailable(p);
    if (ok) return p;
  }
  throw new Error('No available development port in range ' + startPort + '–' + (startPort + 49));
}

module.exports = { findAvailablePort };

if (require.main === module) (async () => {
  const port = await findAvailablePort(BASE_PORT);
  // 清理残留或生产构建污染的 .next 目录，避免 next build 与 next dev 缓存混用导致前端 chunk 404 / React 按钮失活
  const nextDir = path.join(ROOT_DIR, 'frontend', '.next');
  const prodBuildId = path.join(nextDir, 'BUILD_ID');
  if (fs.existsSync(prodBuildId) || (fs.existsSync(nextDir) && !fs.existsSync(path.join(nextDir, 'static')))) {
    try {
      fs.rmSync(nextDir, { recursive: true, force: true });
      console.log('[DevLauncher] Cleared stale/production .next cache before starting Next.js dev server.');
    } catch (_) {}
  }


  if (port !== BASE_PORT) {
    console.log(
      `[DevLauncher] Port ${BASE_PORT} is occupied by a system/other-session process. Automatically switched to port ${port}.`
    );
  } else {
    console.log(`[DevLauncher] Using port ${port}.`);
  }

  const env = {
    ...process.env,
    XC_DEV_PORT: String(port),
    PORT: String(port),
  };

  if (mode === 'frontend') {
    const child = spawn(`npm --prefix frontend run dev -- -p ${port}`, {
      cwd: ROOT_DIR,
      env,
      stdio: 'inherit',
      shell: true,
    });
    child.on('exit', (code) => process.exit(code ?? 0));
  } else {
    // 必须等待 http-get 返回 200（首屏编译就绪）后再拉起 Electron，杜绝半截未 Hydration 页面
    const cmd = `npx concurrently -k "npm --prefix frontend run dev -- -p ${port}" "npx wait-on http-get://127.0.0.1:${port}/ && npx electron ."`;
    const child = spawn(cmd, {
      cwd: ROOT_DIR,
      env,
      stdio: 'inherit',
      shell: true,
    });
    child.on('exit', (code) => process.exit(code ?? 0));
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
