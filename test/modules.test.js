import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import * as shader from '../src/shader.js';
import { EFFECTS, SHOWN } from '../src/ui.js';

// main.js and view.js need a browser to run, but a syntax error can be caught anywhere
test('every source file parses', () => {
  const source = new URL('../src/', import.meta.url);
  for (const file of readdirSync(source)) {
    execFileSync(process.execPath, ['--check', `src/${file}`], { cwd: new URL('..', source) });
  }
});

test('the shader is complete, and avoids what crashes the compiler on Windows', () => {
  const source = shader.traceFragment;
  assert.match(source, /void main\(\)/);
  assert.doesNotMatch(source, /undefined|NaN|\[object/);
  assert.doesNotMatch(source, /-\s*sign\(/);
});

test('every option is on the page', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of [...EFFECTS, ...SHOWN]) assert.match(page, new RegExp(`id="${id}" type="checkbox"`));
});
