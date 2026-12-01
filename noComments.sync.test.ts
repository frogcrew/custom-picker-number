// @vitest-environment node
import { readFileSync } from 'node:fs';
import { generate, TARGET } from './scripts/strip-comments.mjs';

describe('comboNumberColumn.noComments.tsx', () => {
  it('matches comboNumberColumn.tsx with comments removed (run `npm run sync:nocomments` to fix)', () => {
    expect(readFileSync(TARGET, 'utf8')).toBe(generate());
  });
});
