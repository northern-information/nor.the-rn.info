import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'

// Nunjucks autoescape is off (CLAUDE.md), so a value with `"` or `&` breaks
// an attribute unless it goes through `| escape`. URL attributes (href, src)
// are left out: their values come from data that holds URLs.
const TEXT_ATTRIBUTE =
  /\s(alt|title|content|aria-label|placeholder|data-[\w-]+)="([^"]*)"/g
const INTERPOLATION = /\{\{-?\s*([\s\S]*?)\s*-?\}\}/g
const ESCAPED = /\|\s*(escape|e)\s*$/

const srcDir = new URL('../src/', import.meta.url).pathname

test('templates escape interpolations in text attributes', () => {
  const problems = fs
    .readdirSync(srcDir, { recursive: true })
    .filter((file) => file.endsWith('.njk'))
    .flatMap((file) => {
      // Client-side templates ({% raw %}) are not Nunjucks.
      const source = fs
        .readFileSync(path.join(srcDir, file), 'utf8')
        .replace(/\{%-?\s*raw\s*-?%\}[\s\S]*?\{%-?\s*endraw\s*-?%\}/g, '')
      return [...source.matchAll(TEXT_ATTRIBUTE)].flatMap(([, attr, value]) =>
        [...value.matchAll(INTERPOLATION)]
          .filter(([, expr]) => !ESCAPED.test(expr))
          .map(([interpolation]) => `src/${file}: ${attr}="${interpolation}"`)
      )
    })
  assert.deepEqual(problems, [])
})
