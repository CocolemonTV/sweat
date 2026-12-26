import { test as it, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { parse, run } from './sweat.js';
import { pretend } from './pretend.js';
import { starter } from './starter.js';

const wrong = (src, re) => assert.throws(() => parse(src), e => e.ours && e.line >= 1 && re.test(`${e.message} ${e.why}`), src);
/** Runs a workout in pretend time. for: when to press ctrl+c. */
async function gym(src, plan, { stopAt, during, ...opts } = {}) {
  let t = 0, over = false; const q = [], said = [], sleep = ms => new Promise(r => q.push([t + ms, r])), ctl = new AbortController();
  const world = pretend({ sleep, now: () => t, say: (who, s) => said.push(who ? `${who} | ${s}` : s) }, plan);
  during?.(sleep, world); if (stopAt) sleep(stopAt).then(() => ctl.abort());
  const done = run(parse(src), world, { ...opts, signal: ctl.signal }).finally(() => { over = true; });
  for (let idle = 0; !over;) { await new Promise(setImmediate); if (over) break; if (!q.length) { if (++idle > 1000) throw new Error('stuck:\n' + said.join('\n')); continue; } idle = 0; q.sort((a, b) => a[0] - b[0]); const [at, go] = q.shift(); t = at; go(); }
  return { ...await done, said: said.join('\n'), t, on: world.on, cried: world.cried };
}

it('bad form is caught before anything starts', () => {
  wrong('', /nobody showed up/); wrong('lift a "x"', /`a` has no pulse/); wrong('lift a "x" { pulse none } lift a "y" { pulse none }', /two of `a`/);
  wrong('lift a "x" { pulse 1 } lift b "y" { pulse 1 }', /same bench/); wrong('lift a "x" { pulse 70000 }', /no port/); wrong('lift a "x" { pulse none after b }', /isn't coming/);
  wrong('lift a "x" { pulse none after b } lift b "y" { pulse none after a }', /everyone is waiting/); wrong('lift a "x" { pulse none rest 5 }', /5 what/);
  wrong('lift a "x" { puls 3 }', /no idea.*pulse/); wrong('lift a "x', /never closes/); wrong('lift a "x" {', /never closed/); wrong('jog', /warmup, lift/); wrong('lift a "x" { pulse none sets 0 }', /not a number of sets/);
});
it('reps only go to your own machine', () => {
  for (const u of ['https://example.com/', 'http://localhost.evil.com/', 'http://localhost@evil.com/', 'http://192.168.1.5/', 'ftp://localhost/', 'nope']) wrong(`lift a "x" { pulse none } reps 5 "${u}"`, /your own gym/);
  for (const u of ['http://localhost:1/', 'http://127.0.0.1:1/', 'http://[::1]:1/', 'http://shop.localhost/']) parse(`lift a "x" { pulse none } reps 5 "${u}"`);
});
it('a crash is picked up, then given up on, and somebody is told', async () => {
  const r = await gym('lift shop "shop" { pulse 1 sets 3 rest 2s cry "tell" }', () => ({ dies: 3000, last: 'Error: lemons' }));
  assert.equal(r.ok, false); assert.equal(r.said.match(/shop is up/g).length, 3); assert.match(r.said, /set 3 of 3, and there's nothing left/);
  assert.equal(r.cried.length, 1); assert.match(r.cried[0][1], /Error: lemons[^]*dropped it \(exit code 1\)/); assert.equal(r.on.size, 0);
});
it('a freeze is caught even though the program is still running', async () => {
  const r = await gym('lift ear "ear" { pulse 1 every 5s }', (cmd, n) => n === 1 ? { freezes: 20_000 } : {}, { stopAt: 60_000 });
  assert.match(r.said, /ear flatlined[^]*ear is up. set 2 of 3[^]*racked ear/); assert.equal(r.ok, true); assert.equal(r.on.size, 0);
});
it('running well for a minute earns the sets back', async () => {
  const r = await gym('lift a "a" { pulse 1 sets 2 }', () => ({ dies: 90_000 }), { stopAt: 600_000 }); assert.ok(r.said.match(/a is up/g).length > 5, r.said); assert.doesNotMatch(r.said, /nothing left/);
});
it('after waits for a pulse, and closing goes backwards', async () => {
  const src = 'lift ear "ear" { pulse 2 after brain } lift brain "brain" { pulse 1 }', r = await gym(src, c => c === 'brain' ? { up: 5000 } : {}, { stopAt: 20_000 });
  assert.match(r.said, /brain is up[^]*ear is up[^]*racked ear[^]*racked brain/);
  const bad = await gym(src, c => c === 'brain' ? { up: 1e9 } : {}); assert.match(bad.said, /never got a pulse[^]*brain isn't coming/); assert.equal(bad.ok, false);
});
it('a failed or slow warmup stops everything, and the cooldown still happens', async () => {
  for (const [w, plan, re] of [['warmup "w"', { dies: 100 }, /pulled something/], ['warmup "w" spotter 5s', {}, /longer than 5s/]]) {
    const r = await gym(`${w} lift a "a" { pulse none } cooldown "c"`, c => c === 'w' ? plan : { dies: 10, code: 0 }); assert.equal(r.ok, false); assert.match(r.said, re); assert.doesNotMatch(r.said, /a is up/); assert.match(r.said, /cooldown: c/); assert.equal(r.on.size, 0);
  }
});
it('watch: a tool that finishes runs again on the next save, and a test still ends', async () => {
  const src = 'lift tool "tool" { build "make" watch ".blood" pulse none }', plan = () => ({ dies: 300, code: 0 });
  const r = await gym(src, plan, { stopAt: 20_000, during: (sleep, world) => sleep(5000).then(() => world.save('a.blood')) });
  assert.equal(r.said.match(/tool finished\. save something to go again/g).length, 2); assert.equal(r.ok, true); assert.equal((await gym(src, plan, { testing: true })).ok, true);
});
it('new: a file that works for a Blood app, a Node app and an empty folder', () => {
  const make = files => { const dir = mkdtempSync(join(tmpdir(), 'sweat-')); for (const [f, s] of Object.entries(files)) writeFileSync(join(dir, f), s); const made = starter(dir), prog = parse(made.text); return { ...made, l: prog.lifts[0], prog }; };
  const shop = make({ 'package.blood': 'Package {\n name: "my-shop"\n deps: [\n  Dep { name: "http" }\n ]\n}', 'main.blood': 'http.serve(3210)?', 'shop.tears': '' }); assert.equal(shop.l.name, 'my_shop'); assert.equal(shop.l.pulse, 'http://localhost:3210/'); assert.equal(shop.l.cry, 'tears read shop.tears'); assert.equal(shop.prog.forms.length, 1); assert.equal(shop.prog.warmups[0].cmd, 'blood pkg fetch'); assert.equal(shop.tip, '');
  const there = mkdtempSync(join(tmpdir(), 'sweat-')); writeFileSync(join(there, 'package.blood'), 'Package { name: "hi" }'); const pc = parse(starter(there, true).text); assert.equal(pc.lifts[0].cmd, 'out\\hi.exe'); assert.equal(pc.warmups[0].cmd, 'if not exist out mkdir out');
  const dev = make({ 'package.json': '{"name":"@me/2site","scripts":{"dev":"vite --port 5173"}}' }); assert.equal(dev.l.cmd, 'npm run dev'); assert.equal(dev.l.watch, undefined); assert.match(dev.l.pulse, /5173/); assert.equal(dev.l.name, 'app2site');
  assert.equal(make({ 'package.json': 'oops' }).l.cmd, 'node index.js'); assert.equal(make({}).l.pulse, null);
});
it('form: visits and commands, checked for what you said', async () => {
  const r = await gym('lift a "a" { pulse 1 } form "menu" "http://localhost:1/" { says "lemonade" under 1s } form "gone" "DELETE http://localhost:1/" { status 404 } form "words" "http://localhost:1/" { says "beer" } form "tool" "tool" { says "v1" }', c => c === 'tool' ? { dies: 5, code: 0, last: 'tool v1' } : {}, { testing: true });
  assert.equal(r.ok, false); assert.match(r.said, /good  menu[^]*BAD   gone: answered 200, not 404[^]*BAD   words: never said "beer"[^]*good  tool[^]*2 of 4 in good form/); assert.equal(r.on.size, 0);
  assert.equal((await gym('form "x" "x"', () => ({ dies: 5, code: 0 }), { testing: true })).ok, true);
});
it('watch: builds first, and a bad build never knocks over a good one', async () => {
  const src = 'lift shop "shop" { build "make" watch ".blood" pulse 1 sets 2 cry "tell" }', saves = at => (sleep, world) => at.forEach(ms => sleep(ms).then(() => world.save('main.blood')));
  const r = await gym(src, (c, n) => c === 'make' ? { dies: 500, code: n === 2 ? 1 : 0, last: `build ${n}` } : {}, { stopAt: 40_000, during: saves([10_000, 20_000]) });
  assert.match(r.said, /set 1 of 2\.\nmain.blood changed[^]*build 2[^]*the old shop is still up\.\nmain.blood changed[^]*build 3[^]*shop is up. set 1 of 2\.\nracked shop\.$/); assert.equal(r.ok, true); assert.equal(r.on.size, 0);
  const s = await gym(src, (c, n) => c === 'make' ? { dies: 500, code: 0 } : n < 3 ? { dies: 700 } : {}, { stopAt: 40_000, during: saves([20_000]) });
  assert.match(s.said, /nothing left\. fix it and save[^]*main.blood changed[^]*shop is up. set 1 of 2/); assert.equal(s.cried.length, 1);
  wrong('lift a "x" { pulse none watch "src" }', /file endings/);
});
it('test does the reps and goes home', async () => {
  const src = u => `lift a "a" { pulse 1 } reps 200 "http://localhost:1/" { together 20 under ${u} }`;
  const r = await gym(src('100ms'), undefined, { testing: true }); assert.equal(r.ok, true); assert.match(r.said, /200 reps[^]*dropped 0[^]*racked a/);
  assert.equal((await gym(src('1ms'), undefined, { testing: true })).ok, false);
});

// ---- with real programs
// Windows can't send ctrl+c to one program. There, a message does the same thing from the inside.
const win = process.platform === 'win32', HEARS = win ? ['--import', "data:text/javascript,process.on('message',s=>process.emit(s));process.channel.unref()"] : [];
const press = (p, s) => { if (p.exitCode === null) win ? p.connected && p.send(s) : p.kill(s); }, kids = []; after(() => kids.forEach(p => press(p, 'SIGINT'))); // a failed test leaves nothing running
const cli = (args, cwd) => { const p = spawn(process.execPath, [...HEARS, fileURLToPath(new URL('cli.js', import.meta.url)), ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe', ...win ? ['ipc'] : []] }); kids.push(p); let out = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { out += d; }); return { p, out: () => out, end: new Promise(r => p.on('close', r)), sees: async re => { for (let k = 0; k < 200; k++) { if (re.test(out)) return; await new Promise(r => setTimeout(r, 50)); } throw new Error(`never saw ${re} in:\n${out}`); } }; };
const answers = port => fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false);

it('the shop: survives a real crash, and ctrl+c leaves nothing behind', async () => {
  const dir = fileURLToPath(new URL('examples', import.meta.url)), a = cli(['run', 'shop.sweat'], dir);
  await a.sees(/shop is up. set 1/); await fetch('http://127.0.0.1:3210/order?cups=0').catch(() => {}); await a.sees(/dropped it[^]*shop is up. set 2/); assert.equal(await answers(3210), true);
  const b = cli(['run', 'shop.sweat'], dir); assert.equal(await b.end, 1); assert.match(b.out(), /somebody is already on/); assert.equal(await answers(3210), true);
  press(a.p, 'SIGINT'); assert.equal(await a.end, 0); assert.match(a.out(), /racked shop[^]*shop closed/); assert.equal(await answers(3210), false);
  const c = cli(['test', 'shop.sweat'], dir); assert.equal(await c.end, 0, c.out()); assert.match(c.out(), /500 reps[^]*dropped 0[^]*good workout/); assert.equal(await answers(3210), false);
});
it('watch, for real: save a file and the new one is running', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sweat-')), shop = word => writeFileSync(join(dir, 'shop.mjs'), `import('node:http').then(h => h.createServer((q, r) => r.end('${word}')).listen(3212, '127.0.0.1'));`);
  shop('old'); writeFileSync(join(dir, 'a.sweat'), 'lift a "node out.js" { build "node --check shop.mjs && cp shop.mjs out.js && echo built" watch ".mjs" pulse 3212 }');
  const a = cli(['run', 'a.sweat'], dir), says = () => fetch('http://127.0.0.1:3212/').then(r => r.text()); await a.sees(/a is up/); assert.equal(await says(), 'old');
  writeFileSync(join(dir, 'shop.mjs'), 'oh no('); await a.sees(/the old a is still up/); assert.equal(await says(), 'old');
  shop('new'); await a.sees(/still up[^]*shop.mjs changed[^]*a is up/); assert.equal(await says(), 'new'); writeFileSync(join(dir, 'made.mjs'), '// Code generated by a tool from x. DO NOT EDIT.\n1'); await new Promise(r => setTimeout(r, 500)); assert.doesNotMatch(a.out(), /made.mjs changed/);
  press(a.p, 'SIGINT'); assert.equal(await a.end, 0); assert.equal(await answers(3212), false);
});
it('racking a program also racks what it started, even if it ignores you', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sweat-'));
  writeFileSync(join(dir, 'kid.mjs'), "process.on('SIGTERM', () => {}); import('node:http').then(h => h.createServer((q, r) => r.end('hi')).listen(3211, '127.0.0.1'));");
  writeFileSync(join(dir, 'a.sweat'), `lift a "node kid.mjs${win ? '' : ' & wait'}" { pulse 3211 }`);
  const a = cli(['run', 'a.sweat'], dir); await a.sees(/a is up/); press(a.p, 'SIGTERM'); await a.end; assert.equal(await answers(3211), false);
});
