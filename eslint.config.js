import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', '*.zip'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // Math.random() запрещён в генерации мира
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Используй сидируемый PRNG из src/world/rng.ts' },
      ],
      // Page Visibility API запрещён: пауза только через PlatformService
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='hidden'][object.name='document']",
          message: 'Не используй Page Visibility API, пауза только через PlatformService',
        },
        {
          selector: "Literal[value='visibilitychange']",
          message: 'Не используй Page Visibility API, пауза только через PlatformService',
        },
      ],
    },
  },
);
