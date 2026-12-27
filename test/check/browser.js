// Serves this folder and opens it in headless Chrome. Set CHROME if the browser isn't found.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.jpg': 'image/jpeg' };

/** `ready` is an expression that becomes true once the page can be used. */
export async function openPage(path, ready, { width = 1600, height = 900 } = {}) {
  const server = createServer((request, response) => {
    const file = resolve(join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname)));
    if (!file.startsWith(root + sep) || !existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' });
    response.end(readFileSync(file));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));

  const chrome = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((candidate) => candidate && existsSync(candidate));
  if (!chrome) throw new Error('Chrome not found, set CHROME to its path');
  const profile = mkdtempSync(join(tmpdir(), 'wormhole-'));
  const child = spawn(chrome, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--hide-scrollbars', `--window-size=${width},${height}`, 'about:blank',
  ]);
  const close = async () => {
    const gone = new Promise((done) => child.on('exit', done));
    child.kill();
    await gone;
    server.close();
    server.closeAllConnections();
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };
  try {
    const port = await new Promise((done, fail) => {
      let log = '';
      child.stderr.on('data', (data) => {
        log += data;
        const match = log.match(/ws:\/\/127\.0\.0\.1:(\d+)/);
        if (match) done(match[1]);
      });
      child.on('exit', () => fail(new Error(`Chrome quit early: ${log}`)));
    });
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((done) => (socket.onopen = done));
    const waiting = new Map();
    const messages = []; // everything the page complained about
    let broken = false;
    let nextId = 0;
    socket.onmessage = ({ data }) => {
      const { id, method, params, result, error } = JSON.parse(data);
      if (id) waiting.get(id)(error ? { error } : result);
      if (method === 'Runtime.exceptionThrown') {
        messages.push(params.exceptionDetails.exception?.description);
        broken = true;
      }
      if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
        messages.push(params.args.map((a) => a.value ?? a.description).join(' '));
      }
    };
    const send = (method, params = {}) => new Promise((done, fail) => {
      const timer = setTimeout(() => fail(new Error(`No answer to ${method}`)), 30000);
      waiting.set(++nextId, (answer) => (clearTimeout(timer), done(answer)));
      socket.send(JSON.stringify({ id: nextId, method, params }));
    });
    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression, returnByValue: true, awaitPromise: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/${path}` });
    for (let i = 0; !(await evaluate(ready).catch(() => false)); i++) {
      if (broken || i > 200) throw new Error(`The page did not load: ${messages.join('\n')}`);
      await new Promise((done) => setTimeout(done, 50));
    }
    return { evaluate, send, close, messages };
  } catch (error) {
    await close();
    throw error;
  }
}
