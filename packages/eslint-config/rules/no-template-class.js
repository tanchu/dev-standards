const CLASS_PROP = /^class$|className$/i;

/**
 * Многострочный шаблон без подстановок в `className` — обычная строка: в JSX она тоже может
 * занимать несколько строк. Однострочные шаблоны ловят `@stylistic/jsx-curly-brace-presence`
 * и `@stylistic/quotes`, но многострочные они пропускают.
 *
 * Только классы: в других пропах перенос строки — часть значения, а JSX-строка его не сохраняет.
 *
 * @type {import('eslint').Rule.RuleModule}
 */
export const noTemplateClass = {
  meta: {
    type: 'layout',
    docs: { description: 'Запрещает шаблонную строку без подстановок в `className`.' },
    fixable: 'code',
    schema: [],
    messages: {
      useless: 'Шаблонная строка без подстановок: пиши обычной строкой — {{name}}="…".',
    },
  },
  create(context) {
    return {
      'JSXAttribute > JSXExpressionContainer > TemplateLiteral[expressions.length=0]'(node) {
        const container = node.parent;
        const name = context.sourceCode.getText(container.parent.name);
        const { raw } = node.quasis[0].value;
        // Обратная косая, `"` и `&` в JSX-строке значат другое — такой шаблон нужен.
        if (!CLASS_PROP.test(name) || !raw.includes('\n') || /[\\"&]/.test(raw)) {
          return;
        }
        if (context.sourceCode.getCommentsInside(container).length > 0) {
          return;
        }
        context.report({
          node,
          messageId: 'useless',
          data: { name },
          fix: (fixer) => fixer.replaceText(container, `"${raw}"`),
        });
      },
    };
  },
};
