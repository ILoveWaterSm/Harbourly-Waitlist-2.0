// Keeps the look agreed for the app (docs/BUILD-LOOP.md, "Look"): fails on the habits that make a page look generated.
import { globSync, readFileSync } from 'node:fs';
const rules = [
  ['css', /text-transform:\s*uppercase/, 'capitals for labels: use sentence case'],
  ['css', /letter-spacing:\s*0?\.(0[5-9]|[1-9])\d*em/, 'spaced-out letters'],
  ['css', /var\(--font-mono\)/, 'monospace: only for running clocks and codes', /Clock|Code/],
  ['css', /#[0-9a-f]{3,8}\b(?![^;]*(94a3b8|22d66f|0b1628|061024|030b17|13233c|0a1526|000))/i, 'a colour outside the palette', /globals/],
  ['tsx', /[→←]|&rarr;/, 'arrow added to text'],
  ['tsx', / · |&middot;/, 'details strung together with dots: use a comma, a line or space'],
  ['tsx', /\p{Extended_Pictographic}/u, 'emoji'],
];
const allowed = /94a3b8|22d66f|0b1628|061024|030b17|13233c|0a1526|#000/i;
let bad = 0;
for (const file of globSync('src/**/*.{css,tsx}')) {
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\/?\*)/.test(line)) return;
    for (const [ext, re, why, except] of rules) {
      if (!file.endsWith(ext) || except?.test(file) || !re.test(line)) continue;
      if (why.startsWith('a colour') && line.replaceAll(/url\([^)]*\)/g, '').match(/#[0-9a-f]{3,8}\b/gi)?.every((c) => allowed.test(c)) !== false) continue;
      console.log(`${file}:${i + 1}  ${why}\n    ${line.trim().slice(0, 120)}`); bad++;
    }
  });
}
console.log(bad ? `${bad} to fix` : 'Look is clean'); process.exit(bad ? 1 : 0);
