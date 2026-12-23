// Runs the click-throughs in e2e/flows against a real build and database, a few at a time.
//   node e2e/run.mjs [name ...]       SHOTS=1 also saves screenshots to shots/
import { createHash } from 'node:crypto';
import { execSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync } from 'node:fs';
import postgres from 'postgres';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }

const port = process.env.E2E_PORT ?? 3100, base = `http://localhost:${port}`;
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:54329/harbourly_e2e';
const server = spawn('npx', ['next', 'start', '-p', port], { env: { ...process.env, DATABASE_URL, TEST_LOGIN: '1' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
let serverLog = ''; for (const s of [server.stdout, server.stderr]) s.on('data', (d) => (serverLog += d));
const stop = () => { try { process.kill(-server.pid); } catch {} };
process.on('exit', stop);
for (let i = 0; ; i++) {
  if (await fetch(base + '/coaches').then((r) => r.ok, () => false)) break;
  if (i > 80) { console.log('Server did not start\n' + serverLog); process.exit(1); }
  await new Promise((r) => setTimeout(r, 250));
}
const browser = await pw.chromium.launch(), sql = postgres(DATABASE_URL, { max: 4 });
mkdirSync('shots', { recursive: true });

const idOf = (username) => createHash('md5').update('harbourly:' + username).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
function toolkit(problems, contexts) {
  /** Opens a browser as someone from the seed data, or as a visitor. */
  const open = async (username, { width = 1440, height = 900, phone = false } = {}) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: phone ? { width: 390, height: 844 } : { width, height }, hasTouch: phone, isMobile: phone, timezoneId: 'Asia/Singapore' });
    contexts.push(ctx); ctx.setDefaultTimeout(5000);
    if (username) await ctx.addCookies([{ name: 'test-login', value: idOf(username), url: base }]);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => problems.push('page error: ' + e.message));
    page.on('console', (m) => m.type() === 'error' && !/404 \(Not Found\)/.test(m.text()) && problems.push('console: ' + m.text().slice(0, 200)));
    return page;
  };
  const ok = (cond, what) => { if (!cond) throw new Error(what); };
  const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `shots/${name}.png`, fullPage: true });
  /** Nothing pokes out sideways at any width we support. */
  const fits = async (page) => {
    const before = page.viewportSize();
    for (const width of [320, 390, 820, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      ok(over <= 0, `${page.url()} is ${over}px too wide at ${width}`);
    }
    await page.setViewportSize(before);
  };
  return { open, ok, shot, fits, sql, idOf, base };
}

const wanted = process.argv.slice(2).filter((a) => a !== '--');
const names = readdirSync('e2e/flows').map((f) => f.replace('.mjs', '')).filter((n) => !wanted.length || wanted.includes(n));
let failed = 0; const queue = [...names];
await Promise.all([1, 2, 3].map(async () => {
  for (let name; (name = queue.shift()); ) {
    const flow = (await import(`./flows/${name}.mjs`)).default;
    for (const [step, fn] of Object.entries(flow)) {
      const problems = [], contexts = []; let err;
      try { await fn(toolkit(problems, contexts)); } catch (e) { err = e; }
      if (!err && problems.length) err = new Error([...new Set(problems)].join('\n'));
      if (err) { failed++; console.log(`FAIL  ${name}: ${step}\n      ${err.message.split('\n').slice(0, 8).join('\n      ')}`);
        await contexts.at(-1)?.pages()[0]?.screenshot({ path: `shots/FAIL-${name}-${step.replace(/\W+/g, '-')}.png` }).catch(() => {}); }
      await Promise.all(contexts.map((c) => c.close()));
    }
  }
}));
await browser.close(); await sql.end(); stop();
if (failed && serverLog.includes('Error')) console.log(serverLog.slice(-1500));
console.log(failed ? `${failed} failed` : `All click-throughs passed (${names.join(', ')})`);
process.exit(failed || !names.length ? 1 : 0);
