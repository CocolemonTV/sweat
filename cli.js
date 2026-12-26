#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { parse, run, report } from './sweat.js';
import { host } from './host.js';

const [cmd, file] = process.argv.slice(2);
if (!file || !['run', 'check', 'test'].includes(cmd)) { console.error('usage: sweat run shop.sweat\n\n  run    start everything and keep it going. ctrl+c puts it all away\n  test   start everything, check its form, do the reps, put it all away\n  check  read the file and start nothing'); process.exit(2); }
let src; try { src = readFileSync(file, 'utf8'); } catch { console.error(`can't open ${file}`); process.exit(2); }
let prog; try { prog = parse(src); } catch (e) { if (!e.ours) throw e; console.error(report(e, basename(file), src)); process.exit(2); }
if (cmd === 'check') { console.log('good form.'); process.exit(); }

const names = [...prog.lifts.map(l => l.name), 'build', 'warmup', 'cooldown'], wide = Math.max(...names.map(n => n.length)), tint = process.stdout.isTTY ? (s, n) => `\x1b[${n}m${s}\x1b[0m` : s => s;
const say = (who, s) => console.log(who ? `${tint(who.padEnd(wide), 31 + names.indexOf(who) % 6)} | ${s}` : tint(s, 1));
const stop = new AbortController(); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => stop.abort());
const { ok } = await run(prog, host(dirname(resolve(file)), say), { testing: cmd === 'test', signal: stop.signal });
if (cmd === 'test') console.log(ok ? 'good workout.' : 'bad workout.');
process.exit(ok ? 0 : 1);
