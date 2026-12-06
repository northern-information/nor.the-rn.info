import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// The config reads the commit hash with `git` when it loads. Load it from a
// directory outside any repository, as in a build from a tarball, so `git`
// fails.
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'no-git-'))
process.chdir(outside)
process.env.GIT_CEILING_DIRECTORIES = path.dirname(outside)
const { META } = await import('../eleventy.config.js')

test('the build info falls back to "unknown" when git fails', () => {
  assert.equal(META.GIT_HASH, 'unknown')
  assert.equal(META.GIT_HASH_SHORT, 'unknown')
})
