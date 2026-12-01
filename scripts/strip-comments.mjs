import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SOURCE = fileURLToPath(new URL('../comboNumberColumn.tsx', import.meta.url));
export const TARGET = fileURLToPath(new URL('../comboNumberColumn.noComments.tsx', import.meta.url));

export function stripComments(code) {
  let out = '';
  let i = 0;
  const stack = [];
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    const mode = stack[stack.length - 1];

    if (mode === "'" || mode === '"') {
      out += ch;
      if (ch === '\\') out += code[++i];
      else if (ch === mode) stack.pop();
      i++;
      continue;
    }
    if (mode === '`') {
      if (ch === '\\') { out += ch + code[i + 1]; i += 2; continue; }
      if (ch === '`') { stack.pop(); out += ch; i++; continue; }
      if (ch === '$' && next === '{') { stack.push('{'); out += '${'; i += 2; continue; }
      out += ch; i++;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      const stop = end === -1 ? code.length : end + 2;
      out += code.slice(i, stop).replace(/[^\n]/g, '');
      i = stop;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') stack.push(ch);
    else if (ch === '{' && mode === '{') stack.push('{');
    else if (ch === '}' && mode === '{') stack.pop();
    out += ch;
    i++;
  }

  const lines = out.split('\n').map((line) => line.replace(/\s+$/, ''));
  const original = code.split('\n');
  const kept = lines.filter((line, n) => line !== '' || original[n].trim() === '');
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '').replace(/\n*$/, '\n');
}

export function generate() {
  return stripComments(readFileSync(SOURCE, 'utf8'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(TARGET, generate());
  console.log(`Wrote ${TARGET}`);
}
