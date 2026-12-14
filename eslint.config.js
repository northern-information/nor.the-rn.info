import js from '@eslint/js'
import globals from 'globals'

export default [
  {
    ignores: ['dist/', '.wrangler/', 'src/images/', 'src/img-optimized/'],
  },
  js.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
  },
  // Build config, data files, scripts and tests run in Node.
  {
    files: [
      '*.js',
      'lib/**/*.js',
      'scripts/**/*.js',
      'src/**/*.js',
      'test/**/*.js',
    ],
    ignores: ['src/scripts/**'],
    languageOptions: { globals: globals.node },
  },
  // Client scripts run in the browser.
  {
    files: ['src/scripts/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  // The Worker runs on workerd (Service Worker globals such as `caches`).
  {
    files: ['worker/**/*.js'],
    languageOptions: { globals: globals.serviceworker },
  },
]
