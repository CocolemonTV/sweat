// The real world: processes, ports and web addresses.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, watch } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const win = process.platform === 'win32', wait = ms => new Promise(r => setTimeout(r, ms)), GENERATED = 'generated'; // a build's own output is not an edit

export function host(cwd, say) {
  function start(cmd, line, input) {
    // Its own process group, so racking it also gets whatever it started.
    const p = spawn(cmd, { cwd, shell: true, detached: !win, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    if (input !== undefined) { p.stdin.on('error', () => {}); p.stdin.end(input); }
    for (const s of [p.stdout, p.stderr]) createInterface({ input: s }).on('line', line);
    let out = false;
    const gone = new Promise(r => { const bye = code => { out = true; r(code ?? 1); }; p.on('close', bye); p.on('exit', c => setTimeout(bye, 200, c)); p.on('error', e => { line(e.message); bye(1); }); });
    const signal = s => { try { process.kill(-p.pid, s); return true; } catch { return false; } };
    async function rack() {
      if (!p.pid) return;
      if (win) { if (!out) await new Promise(r => spawn('taskkill', ['/pid', p.pid, '/T', '/F']).on('close', r).on('error', r)); return; }
      if (!signal('SIGTERM')) return;
      for (let k = 0; k < 100; k++) { await wait(50); if (!signal(0)) return; }
      signal('SIGKILL');
    }
    return { gone, rack };
  }
  return {
    say, start, sleep: wait, now: () => performance.now(),
    beat: ({ pulse }) => typeof pulse === 'number'
      ? new Promise(r => { const s = connect({ port: pulse, host: 'localhost', timeout: 2000 }), done = v => { s.destroy(); r(v); }; s.on('connect', () => done(true)).on('error', () => done(false)).on('timeout', () => done(false)); })
      : fetch(pulse, { signal: AbortSignal.timeout(2000) }).then(async r => { await r.body?.cancel(); return r.ok; }, () => false),
    ask: ({ url, method, send }) => fetch(url, { method: method ?? (send === undefined ? 'GET' : 'POST'), body: send, headers: /^\s*[{[]/.test(send ?? '') ? { 'content-type': 'application/json' } : {}, signal: AbortSignal.timeout(30_000) }).then(async r => ({ status: r.status, text: await r.text() }), () => ({ status: 0, text: '' })),
    async visit(url) { const t = performance.now(); let ok = false; try { const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000) }); await r.arrayBuffer(); ok = r.status < 400; } catch {} return { ok, ms: performance.now() - t }; },
    /** Tells you when a file with one of these endings really changed. Saving without changes, or a build writing the same thing again, doesn't count. */
    watch(ends, changed) {
      const seen = new Map(), look = f => { try { const s = readFileSync(join(cwd, f)); return /^\W* Code generated .* DO NOT EDIT\.?\s/.test(s.toString('utf8', 0, 200)) ? GENERATED : createHash('sha1').update(s).digest('hex'); } catch { return ''; } }; let timer;
      const skip = f => /(^|[/\\])(\..*|node_modules|target|dist)([/\\]|$)/.test(f), ours = f => ends.some(e => f.endsWith(e)) && !skip(f);
      for (const f of readdirSync(cwd, { recursive: true })) if (ours(f)) seen.set(f, look(f));
      const w = watch(cwd, { recursive: true }, (_, f) => {
        if (!f || !ours(f)) return; const now = look(f); if (now === GENERATED || now === seen.get(f)) return;
        seen.set(f, now); clearTimeout(timer); timer = setTimeout(changed, 120, f); // a save-all is one change
      });
      w.on('error', e => say('', `stopped watching: ${e.message}`));
      return () => { clearTimeout(timer); w.close(); };
    },
    async cry(cmd, text) { const bar = start(cmd, s => say('', s), text); await Promise.race([bar.gone, wait(30_000)]); await bar.rack(); },
  };
}
