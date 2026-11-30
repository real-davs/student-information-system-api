import { defineConfig } from 'oxlint';

export default defineConfig({
  options: {
    typeCheck: true,
    typeAware: true,
  },
  plugins: ['typescript', 'unicorn', 'oxc', 'import', 'promise', 'node', 'vitest'],
  categories: {
    correctness: 'error',
    suspicious: 'error',
    perf: 'error',
  },
  ignorePatterns: [
    'dist',
    'coverage',
    'src/database/migrations',
    'graphify-out',
    '.agents',
    '.claude',
  ],
  rules: {
    'typescript/no-explicit-any': 'error',
    'typescript/no-floating-promises': 'error',
    'typescript/no-misused-promises': 'error',
    // Inside try, a returned promise must be awaited, or the catch never sees its error
    // (a transaction's unique violation would be a 500, not a 409).
    'typescript/return-await': ['error', 'in-try-catch'],
    'typescript/no-non-null-assertion': 'error',
    'typescript/no-unsafe-argument': 'error',
    'typescript/no-unsafe-assignment': 'error',
    'typescript/no-unsafe-call': 'error',
    'typescript/no-unsafe-member-access': 'error',
    'typescript/no-unsafe-return': 'error',
    // Nest modules are empty classes that carry a decorator.
    'typescript/no-extraneous-class': ['error', { allowWithDecorator: true }],
    // Flags `import z from "zod"`, which is a supported way to import it.
    'import/no-named-as-default': 'off',
    // These packages are imported for their side effects.
    'import/no-unassigned-import': ['error', { allow: ['reflect-metadata', 'dotenv/config'] }],
    // Typing every vi.fn() adds noise for little safety.
    'vitest/require-mock-type-parameters': 'off',
    // The second argument is Vitest's failure message.
    'vitest/valid-expect': ['error', { maxArgs: 2 }],
    // Nest types plain option objects as classes.
    'typescript/no-unsafe-class-instance-assignment': 'off',
    // Spreading in `map` copies on purpose; the cost doesn't matter here.
    'oxc/no-map-spread': 'off',
    // A style preference, not a safety check.
    'unicorn/consistent-function-scoping': 'off',
  },
  overrides: [
    {
      files: ['**/*.spec.ts', 'tests/**'],
      rules: {
        // Tests run some steps one after another on purpose.
        'eslint/no-await-in-loop': 'off',
        // Partial mocks need assertions.
        'typescript/no-unsafe-type-assertion': 'off',
      },
    },
  ],
});
