// A pretend world with the same shape as host.js, for the tests and the web page. No real programs run here.
export function pretend({ sleep, now, say, mark }, plan = () => ({})) {
  const on = new Map(), times = {}, cried = [], watchers = new Set();
  return {
    sleep, now, say, mark, on, cried,
    watch: (ends, changed) => { watchers.add(changed); return () => watchers.delete(changed); },
    save: file => watchers.forEach(f => f(file)),
    start(cmd, line) {
      const p = { up: 600, ...plan(cmd, times[cmd] = (times[cmd] ?? 0) + 1) }, born = now(); let end;
      const gone = new Promise(r => { end = r; }), leave = code => { if (on.get(cmd) === bar) on.delete(cmd); end(code); };
      const bar = { gone, rack: async () => leave(143), crash: (words, code = 1) => { if (words) line(words); leave(code); }, frozen: false, beats: () => !bar.frozen && now() - born >= p.up };
      on.set(cmd, bar); if (p.says) line(p.says);
      if (p.dies !== undefined) sleep(p.dies).then(() => on.get(cmd) === bar && bar.crash(p.last, p.code));
      if (p.freezes !== undefined) sleep(p.freezes).then(() => { bar.frozen = true; });
      return bar;
    },
    beat: async l => on.get(l.cmd)?.beats() ?? false,
    async ask({ url }) { await sleep(3); return { status: 200, text: `lemonade from ${url}` }; },
    async visit() { const ms = 4 + Math.random() * 20; await sleep(ms); return { ok: true, ms }; },
    async cry(cmd, text) { cried.push([cmd, text]); say('', `(${cmd}, with the last ${text.split('\n').length} lines)`); },
  };
}
