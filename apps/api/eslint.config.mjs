import base from '@erp/config/eslint';

export default [
  ...base,
  {
    // Nest injects by constructor parameter type, so "type-only" imports would break DI.
    files: ['src/**/*.ts'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
  {
    // Vercel function entry: plain CommonJS that loads the compiled app.
    files: ['api/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { module: 'writable', require: 'readonly' } },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
];
