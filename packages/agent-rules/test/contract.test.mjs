import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { check, GEO_LINE, readContract, setContract } from '../bin/contract.mjs';

const BIN = fileURLToPath(new URL('../bin/contract.mjs', import.meta.url));

function nextSite() {
  const dir = mkdtempSync(join(tmpdir(), 'contract-'));
  writeFileSync(join(dir, 'package.json'), '{\n  "name": "site",\n  "private": true\n}\n');
  writeFileSync(join(dir, 'CLAUDE.md'), '@node_modules/@tanchu/agent-rules/next.md\n@AGENTS.md\n');
  writeFileSync(join(dir, 'AGENTS.md'), '# AGENTS.md\n\nОбщие правила — в пакете.\n\n## Что это\n\nСайт.\n');
  return dir;
}

test('по умолчанию demo и всё согласовано', () => {
  const dir = nextSite();
  assert.equal(readContract(dir), 'demo');
  assert.deepEqual(check(dir), []);
});

test('improvement подключает geo.md перед @AGENTS.md и блок в AGENTS.md', () => {
  const dir = nextSite();
  setContract(dir, 'improvement');
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.minti, { contract: 'improvement' });
  assert.equal(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'),
    `@node_modules/@tanchu/agent-rules/next.md\n${GEO_LINE}\n@AGENTS.md\n`);
  const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
  assert.match(agents, /^# AGENTS\.md\n\nОбщие правила — в пакете\.\n\n<!-- BEGIN:tanchu-contract -->/);
  assert.match(agents, /## Что это/);
  assert.deepEqual(check(dir), []);
});

test('повторный вызов идемпотентен, demo возвращает файлы как были', () => {
  const dir = nextSite();
  const before = ['CLAUDE.md', 'AGENTS.md'].map((f) => readFileSync(join(dir, f), 'utf8'));
  setContract(dir, 'improvement');
  setContract(dir, 'improvement');
  assert.equal(readFileSync(join(dir, 'CLAUDE.md'), 'utf8').split(GEO_LINE).length, 2);
  setContract(dir, 'demo');
  const after = ['CLAUDE.md', 'AGENTS.md'].map((f) => readFileSync(join(dir, f), 'utf8'));
  assert.deepEqual(after, before);
});

test('--check ловит расхождение флага и правил', () => {
  const dir = nextSite();
  writeFileSync(join(dir, 'package.json'), '{"minti":{"contract":"improvement"}}\n');
  assert.equal(check(dir).length, 2);
  assert.throws(() => execFileSync('node', [BIN, '--check', '--dir', dir], { stdio: 'pipe' }));
});

test('site-kit: флаг в site.json', () => {
  const dir = mkdtempSync(join(tmpdir(), 'contract-kit-'));
  writeFileSync(join(dir, 'site.json'), '{\n  "slug": "primer"\n}\n');
  execFileSync('node', [BIN, 'improvement', '--dir', dir]);
  assert.equal(JSON.parse(readFileSync(join(dir, 'site.json'), 'utf8')).contract, 'improvement');
  assert.equal(execFileSync('node', [BIN, '--dir', dir], { encoding: 'utf8' }).trim(), 'improvement');
});

test('неизвестный договор — ошибка', () => {
  assert.throws(() => setContract(nextSite(), 'vip'), /Договор/);
});
