// Writes a first workout for whatever is in a folder.
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

/** Gives back { name, text, tip }. Windows runs these lines in cmd, which has its own words for things. */
export function starter(dir, win = process.platform === 'win32') {
  const read = f => { try { return readFileSync(join(dir, f), 'utf8'); } catch { return ''; } }, tidy = s => s.replace(/^@[^/]*\//, '').replace(/\W+/g, '_').replace(/^(?=\d)|^_+$/, 'app') || 'app';
  const blood = read('package.blood'), node = read('package.json'); let name = tidy(basename(dir)), cmd, lines = [], port, before = '';
  if (blood) {
    name = tidy(/\bname:\s*"([^"]+)"/.exec(blood)?.[1] ?? name); const made = win ? `out\\${name}.exe` : `out/${name}`; cmd = win ? made : `./${made}`;
    lines = [`build "blood build --dev -o ${made}"`, 'watch ".blood"']; before = `${/\bdeps:\s*\[\s*[^\]\s]/.test(blood) ? 'warmup "blood pkg fetch"\n' : ''}warmup "${win ? 'if not exist out mkdir out' : 'mkdir -p out'}"\n\n`;
    port = readdirSync(dir).filter(f => f.endsWith('.blood')).map(read).map(s => /\bserve\w*\(\s*(\d{2,5})\b/.exec(s)?.[1]).find(Boolean);
  } else if (node) {
    let pkg; try { pkg = JSON.parse(node); } catch { pkg = {}; }
    name = tidy(pkg.name ?? name); const { dev, start } = pkg.scripts ?? {}, run = dev ?? start ?? '';
    cmd = dev ? 'npm run dev' : start ? 'npm start' : `node ${pkg.main ?? 'index.js'}`; if (!dev) lines = ['watch ".js .mjs .ts .json"']; // a dev script already reloads itself
    port = /(?:--port|-p|PORT)[ =](\d{2,5})\b/.exec(run)?.[1];
  } else cmd = 'echo change me to what starts your app';
  const letters = readdirSync(dir).find(f => f.endsWith('.tears')); if (letters) lines.push(`cry "tears read ${letters}"`);
  lines.push(port ? `pulse "http://localhost:${port}/"` : 'pulse none    // is it a website? put its port here, like 3000');
  return { name, tip: port ? '' : "if it's a website, put its port after pulse.", text: `${before}lift ${name} "${cmd}" {\n${lines.map(l => `    ${l}\n`).join('')}}\n${port ? `\n// sweat test does this\nform "it answers" "http://localhost:${port}/"\n` : ''}` };
}
