// Starts the Vite dev server, runs tests/e2e.cjs against it, stops the server. usage: npm run test:e2e
const { spawn, spawnSync } = require('child_process');
const http = require('http');
const PORT = 5197; const URL = `http://127.0.0.1:${PORT}/`;
const vite = spawn('npx', ['vite', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], { stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-vite.pid); } catch { /* already gone */ } };
const wait = (n) => new Promise((res, rej) => {
  http.get(URL, (r) => { r.resume(); res(); }).on('error', () => (n > 0 ? setTimeout(() => wait(n - 1).then(res, rej), 400) : rej(new Error('dev server did not start'))));
});
wait(60).then(() => {
  const r = spawnSync('node', ['tests/e2e.cjs', URL], { stdio: 'inherit' });
  stop(); process.exit(r.status ?? 1);
}).catch((e) => { console.error(e); stop(); process.exit(2); });
