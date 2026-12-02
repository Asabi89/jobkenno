// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', '.expo/*'] },
  {
    // Verrou anti-déraillement : empêche toute réintroduction de données mockées dans l'app mobile.
    // Les types partagés vivent dans `@/shared/types` et les images groupées dans `@/shared/assets`.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/mocks', '@/mocks/*'],
              message:
                'Données @/mocks supprimées et interdites : utilisez le backend réel (features/*/api, @/api/*), @/shared/types ou @/shared/assets.',
            },
          ],
        },
      ],
    },
  },
]);
