import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'

const postsDir = new URL('../src/posts/', import.meta.url)
const POST_FILE = /^(\d{4}-\d{2}-\d{2})-.+\.md$/

const posts = fs
  .readdirSync(postsDir)
  .filter((file) => POST_FILE.test(file))
  .map((file) => ({
    file,
    frontmatter:
      fs
        .readFileSync(new URL(file, postsDir), 'utf8')
        .match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? '',
  }))

// Eleventy publishes every Markdown file in src/posts/ as a post, so a stray
// file (for example agent instructions) becomes a public page and feed item.
// .DS_Store is skipped: Finder writes it on macOS, git ignores it and
// Eleventy does not publish it.
test('src/posts/ holds only dated posts and the directory data file', () => {
  const unexpected = fs
    .readdirSync(postsDir)
    .filter(
      (file) =>
        file !== '.DS_Store' &&
        file !== 'posts.11tydata.js' &&
        !POST_FILE.test(file)
    )
  assert.deepEqual(unexpected, [])
})

// The permalink comes from `date`, the sort order of the directory from the
// file name. They must agree.
test('each post date matches the date in its file name', () => {
  const mismatched = posts
    .filter(({ file, frontmatter }) => {
      const date = frontmatter.match(/^date: ["']?(\d{4}-\d{2}-\d{2})/m)?.[1]
      return date !== file.match(POST_FILE)[1]
    })
    .map(({ file }) => file)
  assert.deepEqual(mismatched, [])
})

// CLAUDE.md: always quote titles. `layout` comes from posts.11tydata.js.
test('each post has a quoted title and no layout', () => {
  const problems = posts.flatMap(({ file, frontmatter }) => [
    ...(/^title: ["']/m.test(frontmatter) ? [] : [`${file}: unquoted title`]),
    ...(/^layout:/m.test(frontmatter) ? [`${file}: sets layout`] : []),
  ])
  assert.deepEqual(problems, [])
})
