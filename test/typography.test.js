import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'

// markdown-it's typographer is off, so the site renders these exactly as
// typed. CLAUDE.md asks for straight quotes and three periods instead.
const FORBIDDEN = /[‘’“”…]|&(?:[lr][sd]quo|hellip);/
const TEXT_FILE = /\.(css|js|json|md|njk|txt)$/

test('src/ has no curly quotes or ellipsis characters, typed or as HTML entities', () => {
  const srcDir = new URL('../src/', import.meta.url).pathname
  const problems = fs
    .readdirSync(srcDir, { recursive: true })
    .filter((file) => TEXT_FILE.test(file))
    .flatMap((file) =>
      fs
        .readFileSync(path.join(srcDir, file), 'utf8')
        .split('\n')
        .flatMap((line, index) =>
          FORBIDDEN.test(line) ? [`src/${file}:${index + 1}`] : []
        )
    )
  assert.deepEqual(problems, [])
})
