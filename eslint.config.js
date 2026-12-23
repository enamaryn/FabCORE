// Lint limité (ADR 0002) : modules TypeScript migrés uniquement, sans règles de formatage.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['node_modules/**', 'poc/**', 'design/**', 'scripts/**'] },
  {
    files: ['src/**/*.ts', 'connectors/**/*.ts', 'packages/connector-sdk/**/*.ts', 'web/src/**/*.ts', 'web/src/**/*.tsx'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-floating-promises': ['error', { allowForKnownSafeCalls: [{ from: 'package', package: 'node:test', name: ['test', 'describe', 'it', 'suite'] }] }],
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['connectors/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['**/poc/**', '**/src/domain/**', '**/src/application/**', '**/src/http/**', '**/src/persistence/**', '**/src/config/**'], message: 'Un connecteur ne dépend pas du cœur ou du POC ; utiliser les ports SDK (ADR 0003).' },
      ] }],
    },
  },
  {
    // ADR 0003 : le domaine n'importe que lui-même et les schémas TypeBox.
    files: ['src/domain/**/*.ts'],
    ignores: ['src/domain/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['../*', 'node:*'], message: 'Le domaine ne dépend d’aucune autre couche ni d’aucune I/O (ADR 0003).' },
      ] }],
    },
  },
  {
    // ADR 0003 · MVP-01.1 : les cas d'usage ne dépendent ni du HTTP, ni du stockage, ni du chargement de configuration.
    files: ['src/application/**/*.ts'],
    ignores: ['src/application/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['**/http/**', '**/persistence/**', '**/config/**'], message: 'L’application ne dépend que du domaine ; le HTTP, le stockage et la configuration l’appellent (ADR 0003).' },
      ] }],
    },
  },
  {
    // ADR 0003 · MVP-01.1 : adaptateurs séparés ; les routes passent par l'application, jamais directement par le stockage.
    files: ['src/http/**/*.ts', 'src/config/**/*.ts', 'src/persistence/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['**/http/**', '../persistence/**', '../../persistence/**'], message: 'Un adaptateur n’importe pas un autre adaptateur ; passer par l’application (ADR 0003).' },
      ] }],
    },
  },
);
