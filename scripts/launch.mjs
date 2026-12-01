import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const port = '46329';
const url = `http://127.0.0.1:${port}/console`;

if (!existsSync('dist/index.html') || !existsSync('node_modules/express/package.json')) {
  console.error('Нет готовой сборки MusLoto. Запустите MusLoto.cmd из собранной папки.');
  process.exit(1);
}

const server = spawn(process.execPath, ['server.ts'], {
  env: { ...process.env, NODE_ENV: 'production', PORT: port },
  stdio: ['ignore', 'pipe', 'inherit'],
});

let serverReady = false;
let output = '';
server.stdout.setEncoding('utf8');
server.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
  if (serverReady) return;
  output += chunk;
  // The server prints the console URL from the listen callback.
  if (!output.includes(`http://localhost:${port}/console`)) return;
  serverReady = true;
  output = '';
  if (process.env.MUSLOTO_NO_BROWSER === '1') return;

  const browser = spawn('explorer.exe', [url], { stdio: 'ignore' });
  browser.on('error', () => console.error(`Откройте пульт в браузере: ${url}`));
});

server.on('error', (error) => {
  console.error('Не удалось запустить MusLoto.', error.message);
  process.exitCode = 1;
});
server.on('close', (code) => {
  if (!serverReady) console.error(`Проверьте, не запущена ли другая копия MusLoto на порту ${port}.`);
  process.exitCode = code ?? 1;
});
process.on('SIGINT', () => server.kill());
process.on('SIGTERM', () => server.kill());
