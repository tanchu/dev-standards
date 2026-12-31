import { noCrossRouteImports } from './no-cross-route-imports.js';
import { noTemplateClass } from './no-template-class.js';

/** Свои правила. Один объект на все блоки конфига: ESLint не даёт объявить плагин дважды по-разному. */
export const tanchuPlugin = {
  rules: {
    'no-cross-route-imports': noCrossRouteImports,
    'no-template-class': noTemplateClass,
  },
};
