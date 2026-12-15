#!/usr/bin/env node
// Вид договора сайта и подключённые модули правил (sites.md, «Договор и модули правил»).
//
//   pnpm exec tanchu-contract                 показать текущий договор
//   pnpm exec tanchu-contract improvement     договор на улучшение: подключить geo.md
//   pnpm exec tanchu-contract demo            демо до договора: отключить geo.md
//   pnpm exec tanchu-contract --check         для lint и CI: правила подключены и согласованы, иначе код 1
//   --dir <папка>                             папка сайта (по умолчанию текущая)
//
// Next-сайт: флаг в package.json → "minti": { "contract": … }, строка geo.md в CLAUDE.md
// и блок-напоминание в AGENTS.md (Codex не подставляет @-ссылки).
// --check смотрит ещё: установленный пакет не старее, чем требует package.json; next.md и (для
// сайта студии — есть поле "minti" в package.json) sites.md подключены в CLAUDE.md и названы в AGENTS.md.
// site-kit: флаг в site.json → "contract"; файлов правил там нет.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CONTRACTS = ['demo', 'improvement'];
const PACKAGE = '@tanchu/agent-rules';
const ruleLine = (file) => `@node_modules/${PACKAGE}/${file}`;
export const GEO_LINE = ruleLine('geo.md');
const BEGIN = '<!-- BEGIN:tanchu-contract -->';
const END = '<!-- END:tanchu-contract -->';
const AGENTS_BLOCK = [
  BEGIN,
  'Договор на улучшение сайта (`contract: improvement`): перед работой прочитай также',
  '`node_modules/@tanchu/agent-rules/geo.md` (GEO/AEO/AIO). Блок ведёт `tanchu-contract`.',
  END,
].join('\n');

function readJson(file) {
  const text = readFileSync(file, 'utf8');
  const indent = /^[ \t]+(?=")/m.exec(text)?.[0] ?? '  ';
  return { data: JSON.parse(text), indent };
}

function writeJson(file, { data, indent }) {
  writeFileSync(file, `${JSON.stringify(data, null, indent)}\n`);
}

/** Где лежит флаг: { kind: 'next' | 'site-kit', file }. */
export function locate(dir) {
  const site = join(dir, 'site.json');
  const pkg = join(dir, 'package.json');
  if (existsSync(pkg) && existsSync(join(dir, 'CLAUDE.md'))) return { kind: 'next', file: pkg };
  if (existsSync(site)) return { kind: 'site-kit', file: site };
  if (existsSync(pkg)) return { kind: 'next', file: pkg };
  throw new Error(`В ${dir} нет ни package.json, ни site.json`);
}

export function readContract(dir) {
  const { kind, file } = locate(dir);
  const { data } = readJson(file);
  return (kind === 'next' ? data.minti?.contract : data.contract) ?? 'demo';
}

function withGeoLine(text, on) {
  const lines = text.split('\n').filter((l) => l.trim() !== GEO_LINE);
  if (on) {
    const at = lines.findIndex((l) => l.trim() === '@AGENTS.md');
    lines.splice(at === -1 ? lines.length : at, 0, GEO_LINE);
  }
  return lines.join('\n').replace(/\n*$/, '\n');
}

function withAgentsBlock(text, on) {
  const re = new RegExp(`\\n*${BEGIN}[\\s\\S]*?${END}\\n*`);
  let out = text.replace(re, '\n\n');
  if (on) {
    // После первого абзаца (заголовок и вводная), чтобы агент увидел блок сразу.
    const m = /^(#[^\n]*\n(?:\n?[^\n#][^\n]*\n)*)/.exec(out);
    out = m ? `${m[1]}\n${AGENTS_BLOCK}\n\n${out.slice(m[1].length).replace(/^\n+/, '')}`
      : `${AGENTS_BLOCK}\n\n${out}`;
  }
  return out.replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '').replace(/\n*$/, '\n');
}

/** Нижняя граница диапазона из package.json: «^1.3.0» → [1, 3, 0]; не версия («workspace:*») — null. */
function minVersion(range) {
  const m = /^[\^~>=\s]*(\d+)\.(\d+)\.(\d+)/.exec(range ?? '');
  return m && m.slice(1).map(Number);
}

/** Установленный пакет старее нужного: package.json обновили (git pull), а pnpm install не сделали. */
export function isOlder(installed, range) {
  const have = minVersion(installed);
  const need = minVersion(range);
  if (!have || !need) return false;
  const i = need.findIndex((n, k) => n !== have[k]);
  return i !== -1 && have[i] < need[i];
}

/** Правила подключены и не устарели: версия пакета, next.md и sites.md в CLAUDE.md и AGENTS.md. */
function checkRules(dir, installed) {
  const problems = [];
  const { data } = readJson(join(dir, 'package.json'));
  const range = data.devDependencies?.[PACKAGE] ?? data.dependencies?.[PACKAGE];
  if (isOlder(installed, range)) {
    problems.push(`установлен ${PACKAGE} ${installed}, а package.json требует ${range} — pnpm install`);
  }
  // Сайт студии отмечен полем "minti" (его ставит шаблон); остальным проектам sites.md не нужен.
  const files = data.minti ? ['next.md', 'sites.md'] : [];
  const claude = join(dir, 'CLAUDE.md');
  const lines = existsSync(claude)
    ? readFileSync(claude, 'utf8').split('\n').map((l) => l.trim()) : [];
  const agents = join(dir, 'AGENTS.md');
  const agentsText = existsSync(agents) ? readFileSync(agents, 'utf8') : '';
  for (const f of files) {
    if (!lines.includes(ruleLine(f))) problems.push(`CLAUDE.md: нет строки ${ruleLine(f)}`);
    // Codex не подставляет @-ссылки: путь к правилам должен быть назван в AGENTS.md.
    if (!agentsText.includes(`node_modules/${PACKAGE}/${f}`)) {
      problems.push(`AGENTS.md: не назван node_modules/${PACKAGE}/${f}`);
    }
  }
  return problems;
}

const ownVersion = () => JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version;

/** Список расхождений между флагом и файлами правил (пусто — всё согласовано). */
export function check(dir, installed = ownVersion()) {
  const { kind } = locate(dir);
  const contract = readContract(dir);
  const problems = [];
  if (!CONTRACTS.includes(contract)) problems.push(`неизвестный договор "${contract}"`);
  if (kind !== 'next') return problems;
  problems.push(...checkRules(dir, installed));
  const on = contract === 'improvement';
  const claude = join(dir, 'CLAUDE.md');
  if (existsSync(claude)) {
    const has = readFileSync(claude, 'utf8').split('\n').some((l) => l.trim() === GEO_LINE);
    if (has !== on) problems.push(`CLAUDE.md: строка geo.md ${on ? 'нужна' : 'лишняя'}`);
  }
  const agents = join(dir, 'AGENTS.md');
  if (existsSync(agents)) {
    const has = readFileSync(agents, 'utf8').includes(BEGIN);
    if (has !== on) problems.push(`AGENTS.md: блок tanchu-contract ${on ? 'нужен' : 'лишний'}`);
  }
  return problems;
}

export function setContract(dir, contract) {
  if (!CONTRACTS.includes(contract)) {
    throw new Error(`Договор — один из: ${CONTRACTS.join(', ')}`);
  }
  const { kind, file } = locate(dir);
  const json = readJson(file);
  if (kind === 'next') json.data.minti = { ...json.data.minti, contract };
  else json.data.contract = contract;
  writeJson(file, json);
  if (kind !== 'next') return;
  const on = contract === 'improvement';
  const claude = join(dir, 'CLAUDE.md');
  if (existsSync(claude)) writeFileSync(claude, withGeoLine(readFileSync(claude, 'utf8'), on));
  const agents = join(dir, 'AGENTS.md');
  if (existsSync(agents)) writeFileSync(agents, withAgentsBlock(readFileSync(agents, 'utf8'), on));
}

function main(argv) {
  const args = [...argv];
  let dir = '.';
  const d = args.indexOf('--dir');
  if (d !== -1) [, dir] = args.splice(d, 2);
  dir = resolve(dir);
  const [cmd] = args;
  if (!cmd) {
    console.log(readContract(dir));
    return 0;
  }
  if (cmd === '--check') {
    const problems = check(dir);
    for (const p of problems) console.error(`tanchu-contract: ${p}`);
    if (problems.length) console.error('geo.md и блок договора правит pnpm exec tanchu-contract <demo|improvement>, остальное — руками');
    return problems.length ? 1 : 0;
  }
  setContract(dir, cmd);
  console.log(`contract: ${cmd}`);
  return 0;
}

const isMain = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`tanchu-contract: ${error.message}`);
    process.exitCode = 2;
  }
}
