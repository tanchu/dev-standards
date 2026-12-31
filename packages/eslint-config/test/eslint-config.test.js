import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { defineNextConfig } from '../index.js';

const cwd = fileURLToPath(new URL('./fixture/', import.meta.url));

async function lint(file) {
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: defineNextConfig({
      tsconfigRootDir: cwd,
      tailwind: { entryPoint: 'src/app/globals.css', ignoreUnknown: ['^fx-'] },
    }),
  });
  const [result] = await eslint.lintFiles([file]);
  return result.messages.map((m) => `${m.ruleId}: ${m.message}`);
}

test('ловит нарушения правил стека', async () => {
  const messages = await lint('src/bad.tsx');
  const has = (ruleId, text) => messages.some((m) => m.startsWith(ruleId) && (!text || m.includes(text)));

  assert.ok(has('better-tailwindcss/enforce-canonical-classes', 'gap-y-15'), 'gap-y-[60px] → gap-y-15 в константе');
  assert.ok(has('better-tailwindcss/enforce-canonical-classes', 'max-w-300'), 'max-w-[1200px] → max-w-300');
  const textSizes = messages.filter((m) => m.includes('Размер текста не из токенов'));
  assert.equal(textSizes.length, 4, 'text-[13px], sm:text-[15px]/[22px], text-[2.5rem], text-[0.8125rem]');
  const pxSizes = messages.filter((m) => m.includes('Размер в px'));
  assert.ok(pxSizes.length >= 2, 'py-[clamp(20px,…)] и text-[13px]');
  assert.ok(has('better-tailwindcss/no-restricted-classes', 'Брейкпоинт в px'), 'max-[959px]:');
  assert.ok(has('better-tailwindcss/no-restricted-classes', 'Цвет прямо в классе'), 'bg-[#384c3c]');
  assert.ok(has('no-restricted-syntax', 'React.X'), 'React.ReactNode');
  assert.ok(has('jsx-a11y/alt-text'), '<img> без alt');
  assert.ok(!has('better-tailwindcss/no-unknown-classes'), 'fx-reveal разрешён через ignoreUnknown');
});

test('чистый файл проходит без замечаний', async () => {
  assert.deepEqual(await lint('src/good.tsx'), []);
});

test('модули одного маршрута app/ не импортируются из другого', async () => {
  const crossRoute = (await lint('src/app/about/page.tsx'))
    .filter((m) => m.startsWith('@tanchu/no-cross-route-imports'));
  // Чужая страница (`../shop/_components/card`, в том числе через `@/` и реэкспорт) и
  // `_components` родительского маршрута — ошибка; свои `_components` и `src/components` — нет.
  assert.equal(crossRoute.length, 3, crossRoute.join('\n'));
  assert.ok(crossRoute.some((m) => m.includes('«../shop/_components/card»') && m.includes('src/components')));
  assert.ok(crossRoute.some((m) => m.includes('«@/app/shop/_components/card»')));
  assert.ok(crossRoute.some((m) => m.includes('«../_components/shared-note»')));
  assert.deepEqual(await lint('src/app/about/_components/hero.tsx'), []);
});

test('слои зависят сверху вниз, импорты только через @/', async () => {
  const components = await lint('src/components/layer-violation.tsx');
  const lib = await lint('src/lib/format.ts');
  const has = (messages, ruleId, text) => messages.some((m) => m.startsWith(ruleId) && (!text || m.includes(text)));

  assert.ok(has(components, 'boundaries/dependencies', '`components` не импортирует `app`'), components.join('\n'));
  assert.ok(has(lib, 'boundaries/dependencies', '`lib` не импортирует `components`'), lib.join('\n'));
  assert.ok(has(components, 'no-restricted-syntax', 'только через `@/`'), 'реэкспорт ../');
  assert.ok(has(lib, 'no-restricted-syntax', 'только через `@/`'), 'import(../)');
  const page = await lint('src/app/about/page.tsx');
  assert.equal(page.filter((m) => m.startsWith('no-relative-import-paths')).length, 4, page.join('\n'));
});

test('eslint --fix переписывает относительный импорт на @/', async () => {
  const eslint = new ESLint({
    cwd,
    fix: true,
    overrideConfigFile: true,
    overrideConfig: defineNextConfig({ tsconfigRootDir: cwd }),
  });
  const [result] = await eslint.lintFiles(['src/app/about/page.tsx']);
  assert.match(result.output, /from '@\/app\/about\/_components\/hero'/);
  assert.match(result.output, /from '@\/app\/shop\/_components\/card'/);
});

test('eslint --fix приводит классы без подстановок к обычной строке', async () => {
  const eslint = new ESLint({
    cwd,
    fix: true,
    overrideConfigFile: true,
    overrideConfig: defineNextConfig({
      tsconfigRootDir: cwd,
      tailwind: { entryPoint: 'src/app/globals.css' },
    }),
  });
  const [result] = await eslint.lintFiles(['src/jsx-curly.tsx']);
  assert.deepEqual(result.messages, []);
  assert.match(result.output, /<div className="flex">/);
  assert.match(result.output, /<p className="grid">/);
  // Многострочный шаблон без подстановок — обычная строка, переносы остаются.
  assert.match(result.output, /className="\n\s+flex flex-col items-start gap-6\n\s+@3xl:flex-row [^`]+?\n\s+"\n/);
  // Длинную строку правило переносов тоже оставляет в обычных кавычках.
  assert.match(result.output, /<b\n\s+className="\n\s+flex min-h-screen [^`]+?\n\s+"\n/);
  // В cn(…) и в title перенос строки без шаблона не записать.
  assert.match(result.output, /cn\(`\n/);
  assert.match(result.output, /title=\{`Первая\nВторая`\}/);
  // Шаблон с подстановкой, выражение и текст внутри элемента остаются как были.
  assert.match(result.output, /className=\{`\n\s+\$\{className\}\n\s+flex\n\s+@3xl:grid\n\s+`\}/);
  assert.match(result.output, /className=\{className\}/);
  assert.match(result.output, /\{'текст'\}/);
});

test('без Tailwind правила Tailwind не подключаются', () => {
  const config = defineNextConfig({ tsconfigRootDir: cwd });
  assert.ok(config.every((block) => !block.plugins?.['better-tailwindcss']));
});

test('требует tsconfigRootDir', () => {
  assert.throws(() => defineNextConfig({}), /tsconfigRootDir/);
});

test('import-x/no-cycle: ловит длинные циклы и не трогает циклы только по типам', async () => {
  const long = await lint('src/lib/cycle/step1.ts');
  assert.ok(long.some((m) => m.startsWith('import-x/no-cycle')), `цикл из 6 файлов: ${long.join('\n')}`);
  assert.deepEqual(await lint('src/lib/cycle/type-first.ts'), [], 'import type в итоговый JS не попадает');
});
