// Sweat: says how hard your programs work. Starts them, checks their pulse, picks them up, puts them away.
const STAND = 30_000, MISSES = 3, TAIL = 40, WELL = 60_000, REBUILT = 'rebuilt';
const oops = (msg, line, why = '') => Object.assign(new Error(msg), { line, why, ours: true });

// ---- parsing
const TOKEN = /\s+|\/\/.*|(\d+(?:\.\d+)?(?:ms|s|m|h)?\b)|("(?:[^"\\\n]|\\.)*")|([A-Za-z_][\w-]*)|([{},])/y;
const UNIT = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };

function lex(src) {
  const out = []; let line = 1; TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    const at = TOKEN.lastIndex, m = TOKEN.exec(src);
    if (!m) throw src[at] === '"' ? oops('unfinished set', line, 'this string never closes') : oops(`no idea what \`${src[at]}\` is`, line);
    const [all, num, str, word, op] = m;
    if (num || str || word || op) out.push({ k: num ? 'num' : str ? 'str' : word ? 'word' : 'op', v: str ? str.slice(1, -1).replace(/\\(["\\])/g, '$1') : all, line });
    line += all.split('\n').length - 1;
  }
  return [...out, { k: 'end', v: 'the end of the file', line }];
}

export function parse(src) {
  const toks = lex(src); let i = 0;
  const cur = () => toks[i], is = v => cur().v === v && cur().k !== 'str' && cur().k !== 'end', take = v => is(v) && toks[i++];
  const want = (k, what) => cur().k === k ? toks[i++].v : (() => { throw oops(`expected ${what} but found \`${cur().v}\``, cur().line); })();
  const text = what => want('str', `${what} in quotes`);
  const count = what => { const { line, v } = cur(), n = +want('num', what); if (!Number.isInteger(n) || n < 1) throw oops(`${v} is not a number of ${what}`, line); return n; };
  const time = () => { const { line, v } = cur(), m = /^([\d.]+)(ms|s|m|h)$/.exec(want('num', 'a time')); if (!m) throw oops(`${v} what?`, line, `say ${v}s, ${v}m or ${v}ms`); return m[1] * UNIT[m[2]]; };
  const block = (o, words) => {
    if (!take('{')) return o;
    while (!take('}')) { const { v, line, k } = cur(); if (k !== 'word' || !Object.hasOwn(words, v)) throw oops(k === 'end' ? 'a `{` was never closed' : `no idea what \`${v}\` is`, line, `in here you can say: ${Object.keys(words).join(', ')}`); i++; words[v](); }
    return o;
  };

  const prog = { warmups: [], lifts: [], forms: [], reps: [], cooldowns: [] };
  const step = list => { const s = { line: toks[i - 1].line, cmd: text('a command') }; if (take('spotter')) s.limit = time(); list.push(s); };
  while (cur().k !== 'end') {
    const { line } = cur();
    if (take('warmup')) step(prog.warmups);
    else if (take('cooldown')) step(prog.cooldowns);
    else if (take('lift')) {
      const l = { line, name: want('word', 'a name'), cmd: text('a command'), every: 5000, sets: 3, rest: 1000, after: [] };
      prog.lifts.push(block(l, {
        pulse: () => { l.pulse = take('none') ? null : cur().k === 'num' ? count('port') : text('a port, an address, or none'); if (take('every')) l.every = time(); },
        build: () => { l.build = text('a command'); }, watch: () => { l.watch = text('file endings, like ".blood",').split(/[\s,]+/).filter(Boolean); },
        sets: () => { l.sets = count('sets'); }, rest: () => { l.rest = time(); }, cry: () => { l.cry = text('a command'); },
        after: () => { do l.after.push(want('word', 'a name')); while (take(',')); } }));
    }
    else if (take('form')) {
      const f = { line, name: text('a name'), says: [] }, what = text('an address or a command'), web = /^(?:([A-Z]+)\s+)?(https?:\/\/\S+)$/.exec(what);
      Object.assign(f, web ? { url: web[2], method: web[1] } : { cmd: what });
      prog.forms.push(block(f, { says: () => { f.says.push(text('some words')); }, send: () => { f.send = text('what to send'); }, status: () => { f.status = +want('num', 'a number'); }, under: () => { f.under = time(); } }));
    }
    else if (take('reps')) { const r = { line, count: count('reps'), url: text('an address'), together: 10 }; prog.reps.push(block(r, { together: () => { r.together = count('visitors'); }, under: () => { r.under = time(); } })); }
    else throw oops(`no idea what \`${cur().v}\` is`, line, 'a workout is made of: warmup, lift, form, reps, cooldown');
  }
  check(prog); return prog;
}

// ---- checking your form
const local = u => { try { const { protocol, hostname: h } = new URL(u); return /^https?:$/.test(protocol) && (h === 'localhost' || h.endsWith('.localhost') || h === '127.0.0.1' || h === '[::1]'); } catch { return false; } };

function check({ warmups, lifts, forms, reps }) {
  if (!lifts.length && !warmups.length && !forms.length) throw oops('nobody showed up', 1, 'there is nothing to lift in here');
  const seen = new Map(), pulses = new Map();
  for (const l of lifts) {
    if (seen.has(l.name)) throw oops(`there are two of \`${l.name}\``, l.line, 'give one of them another name');
    seen.set(l.name, l);
    if (l.pulse === undefined) throw oops(`\`${l.name}\` has no pulse`, l.line, 'how would you know it\'s still alive? add: pulse 3000, or pulse "http://localhost:3000/", or pulse none');
    if (l.pulse > 65535) throw oops(`there is no port ${l.pulse}`, l.line, 'they stop at 65535');
    if (l.pulse !== null && pulses.has(l.pulse)) throw oops(`\`${pulses.get(l.pulse)}\` and \`${l.name}\` are on the same bench`, l.line, `they both answer on ${l.pulse}`);
    pulses.set(l.pulse, l.name);
    if (l.watch && (!l.watch.length || l.watch.some(w => !/^\.\w+$/.test(w)))) throw oops(`\`${l.name}\` doesn't know what to watch`, l.line, 'give it file endings: watch ".blood .tears"');
  }
  const wait = (l, path) => { for (const n of l.after) {
    if (!seen.has(n)) throw oops(`\`${l.name}\` is waiting for \`${n}\`, who isn't coming`, l.line);
    if (path.includes(n)) throw oops(`everyone is waiting for everyone: ${[...path.slice(path.indexOf(n)), n].join(', ')}`, l.line);
    wait(seen.get(n), [...path, n]);
  } };
  for (const l of lifts) wait(l, [l.name]);
  for (const r of reps) {
    if (!local(r.url)) throw oops('you can only train at your own gym', r.line, 'reps go to localhost. flooding somebody else\'s site is an attack');
    if (!lifts.length) throw oops('there is nothing to test', r.line, 'lift the program these reps are for');
  }
}

// ---- working out
const nice = ms => ms < 1000 ? `${Math.round(ms)}ms` : ms < 60_000 ? `${+(ms / 1000).toFixed(1)}s` : `${+(ms / 60_000).toFixed(1)}m`;

/**
 * Runs a workout. host does the outside world (see host.js): start, beat, visit, watch, cry, sleep, now, say.
 * With testing it waits until everything is up, does the reps, and goes home. Gives back { ok }.
 */
export async function run(prog, host, { testing = false, signal } = {}) {
  const { say, sleep, now } = host, held = new Map(); let ok = true, over = false, end;
  const ended = new Promise(r => { end = () => { over = true; r(); }; });
  if (signal?.aborted) end(); else signal?.addEventListener('abort', end);
  const up = new Map(prog.lifts.map(l => { let set; const p = new Promise(r => { set = r; }); return [l.name, { p, set }]; }));
  const mark = (l, state, set) => host.mark?.(l.name, state, set);

  /** One command from start to finish. Gives back what went wrong, or nothing. */
  async function job({ cmd, limit }, what, evenIfOver) {
    const bar = host.start(cmd, s => say(what, s)), late = {};
    const code = await Promise.race([bar.gone, ...evenIfOver ? [] : [ended], ...limit ? [sleep(limit).then(() => late)] : []]);
    await bar.rack();
    return code === late ? `the spotter stepped in. that took longer than ${nice(limit)}.` : code ? `pulled something during the ${what} (exit code ${code}).` : '';
  }
  async function once(step, what, evenIfOver) { say('', `${what}: ${step.cmd}`); const why = await job(step, what, evenIfOver); if (why) { say('', why); ok = false; } return !why; }

  /** Stands next to one program until it ends. Nothing back means it finished, or we're closing. */
  async function watch(l, bar, set, standing, edits) {
    let code, alive = false, misses = 0; const born = now(), gone = bar.gone.then(c => { code = c; });
    const stand = () => { alive = true; standing.since = now(); mark(l, 'up', set); say('', `${l.name} is up. set ${set} of ${l.sets}.`); up.get(l.name).set(true); };
    if (l.pulse === null) stand();
    for (;;) {
      await Promise.race([gone, ended, edits.next, sleep(alive ? l.every : 250)]);
      if (over || code === 0) return;
      if (code !== undefined) return `dropped it (exit code ${code})`;
      // Build while the old one keeps working. A bad build never knocks over a good one.
      if (edits.file) { if (await rebuild(l, edits)) return REBUILT; if (over) return; say('', `the old ${l.name} is still up.`); }
      if (l.pulse === null) continue;
      if (await host.beat(l)) { misses = 0; if (!alive) stand(); }
      else if (code !== undefined) continue;
      else if (!alive) { if (now() - born > STAND) return `never got a pulse in ${nice(STAND)}`; }
      else if (++misses === MISSES) return `flatlined. still running, but it missed ${MISSES} beats`;
    }
  }

  /** Builds after an edit, again if there was another edit meanwhile. Gives back whether it built. */
  async function rebuild(l, edits) {
    for (;;) {
      say('', `${edits.file} changed.`); edits.again(); if (!l.build) return true;
      const why = await job({ cmd: l.build }, 'build'); if (over) return false;
      if (!edits.file) { if (why) say('', why); return !why; }
    }
  }

  async function lift(l) {
    const edits = { again() { this.file = ''; this.next = new Promise(r => { this.poke = f => { this.file = f; r(); }; }); } }; edits.again();
    const quit = async (why, tail = []) => { ok = false; mark(l, 'done'); say('', why); if (l.cry && !over) await host.cry(l.cry, [...tail, why].join('\n')); up.get(l.name).set(false); };
    for (const n of l.after) if (!await up.get(n).p) return over ? undefined : quit(`${l.name} was waiting for ${n}, and ${n} isn't coming.`);
    if (over) return;
    if (l.pulse !== null && await host.beat(l)) return quit(`somebody is already on ${l.pulse}. ${l.name} can't start until they rack it.`);
    const unwatch = l.watch && host.watch(l.watch, f => edits.poke(f));
    try { await sets(l, edits, quit); } finally { unwatch?.(); }
  }

  async function sets(l, edits, quit) {
    /** Out of ideas. With a watch we wait for you to fix it, without one that's the end. */
    const stuck = async (why, tail) => {
      if (!l.watch) { await quit(why, tail); return true; }
      mark(l, 'waiting'); say('', `${why} fix it and save.`); if (l.cry) await host.cry(l.cry, [...tail, why].join('\n'));
      do await Promise.race([ended, edits.next]); while (!over && !await rebuild(l, edits)); return over;
    };
    if (l.build) { say('', `build: ${l.build}`); const why = await job({ cmd: l.build }, 'build'); if (over || (why && await stuck(why, []))) return; }
    for (let set = 1; !over; set++) {
      const tail = [], standing = {}; mark(l, 'starting', set);
      const bar = host.start(l.cmd, s => { tail.push(s); if (tail.length > TAIL) tail.shift(); say(l.name, s); }); held.set(l.name, bar);
      const why = await watch(l, bar, set, standing, edits);
      if (over) return;
      await bar.rack(); held.delete(l.name);
      if (why === REBUILT) { set = 0; continue; }
      if (!why) {
        mark(l, 'finished'); up.get(l.name).set(true); if (!l.watch || testing) { say('', `${l.name} finished.`); return; }
        say('', `${l.name} finished. save something to go again.`); // a tool, not a server: the next save runs it again
        do await Promise.race([ended, edits.next]); while (!over && !await rebuild(l, edits)); if (over) return; set = 0; continue;
      }
      if (now() - standing.since > WELL) set = 1; // it earned its sets back
      if (set >= l.sets) { if (await stuck(`${l.name} ${why}. that was set ${set} of ${l.sets}, and there's nothing left.`, tail)) return; set = 0; continue; }
      mark(l, 'resting', set); say('', `${l.name} ${why}. resting ${nice(l.rest)}.`);
      await Promise.race([ended, sleep(l.rest)]);
    }
  }

  /** One visit, or one command, and whether it did what you said it would. */
  async function form(f) {
    const tail = [], t = now(), late = `took longer than ${nice(f.under ?? 0)}`; let got;
    if (f.url) got = await host.ask(f); else { const bar = host.start(f.cmd, s => tail.push(s)); got = { status: await Promise.race([bar.gone, sleep(f.under ?? 60_000)]), text: '' }; await bar.rack(); got.text = tail.join('\n'); }
    const ms = now() - t, missing = f.says.find(w => !got.text.includes(w)), right = f.status !== undefined ? got.status === f.status : f.url ? got.status >= 200 && got.status < 400 : got.status === 0;
    const wrong = f.under !== undefined && ms > f.under ? late : !got.status && f.url ? 'got no answer' : !right ? `answered ${got.status}${f.status === undefined ? '' : `, not ${f.status}`}` : missing !== undefined ? `never said "${missing}". it said "${got.text.trim().slice(0, 120)}"` : '';
    if (wrong) ok = false; say('', wrong ? `  BAD   ${f.name}: ${wrong}` : `  good  ${f.name} (${nice(ms)})`); return !wrong;
  }

  async function rep(r) {
    const all = [], t = now(); let left = r.count;
    await Promise.all(Array.from({ length: Math.min(r.together, r.count) }, async () => { while (left-- > 0 && !over) all.push(await host.visit(r.url)); }));
    if (over) return;
    const ms = all.map(a => a.ms).sort((a, b) => a - b), at = q => ms[Math.min(ms.length - 1, Math.floor(ms.length * q))], dropped = all.filter(a => !a.ok).length, slow = r.under !== undefined && at(.95) > r.under;
    say('', `${r.count} reps on ${r.url}, ${r.together} at a time, in ${nice(now() - t)}.`);
    say('', `  half under ${nice(at(.5))}, 95% under ${nice(at(.95))}, slowest ${nice(ms.at(-1))}. dropped ${dropped}.`);
    if (dropped || slow) { ok = false; say('', dropped ? `  cramp. ${dropped} of them got no answer or an error.` : `  too slow. you said 95% under ${nice(r.under)}.`); }
  }

  let ready = true;
  for (const w of prog.warmups) if (over || !(ready = await once(w, 'warmup'))) break;
  if (ready && !over) {
    const lifts = Promise.all(prog.lifts.map(lift));
    if (testing) {
      const stood = await Promise.race([ended, Promise.all([...up.values()].map(u => u.p))]);
      if (stood?.every(Boolean)) {
        let good = 0; for (const f of prog.forms) if (!over && await form(f)) good++;
        if (prog.forms.length) say('', `${good} of ${prog.forms.length} in good form.`);
        for (const r of prog.reps) if (!over) await rep(r);
      }
    } else await Promise.race([ended, lifts]);
    end(); for (const u of up.values()) u.set(false);
    await lifts;
  }
  for (const [name, bar] of [...held].reverse()) { await bar.rack(); say('', `racked ${name}.`); }
  for (const c of prog.cooldowns) await once(c, 'cooldown', true);
  return { ok };
}

export const report = (e, file, src) => `error: ${e.message}\n  --> ${file}:${e.line}\n   |  ${(src.split('\n')[e.line - 1] ?? '').trim()}${e.why ? `\n   = ${e.why}` : ''}`;
