import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { getReleasePost } from '../lib/releasePosts.js'

const release = {
  title: '𝔓𝔰𝔞𝔩𝔪𝔰',
  project: 'DJ STUXNET',
  project_slug: 'dj-stuxnet',
  release_slug: 'psalms',
  released: '02025-06-21',
  type: 'Mix',
  format: 'Digital',
  label: 'Intertext',
  cover_url: 'https://assets.the-rn.info/psalms.jpg',
  tracks: [
    { number: 1, title: 'One', length: '00:03:45' },
    { number: 2, title: 'Two', length: '01:03:45' },
    { number: 3, title: 'Three' },
  ],
  notes: '<p>Notes.</p>',
  credits: '<p>Credits.</p>',
}

test('a release becomes a dated post with its title, tracks, notes and credits', () => {
  const { file, content, data } = getReleasePost(release, 'canonical')
  assert.equal(file, '2025-06-21-psalms.md')
  assert.equal(data.title, '𝔓𝔰𝔞𝔩𝔪𝔰')
  assert.equal(data.date.toISOString(), '2025-06-21T00:00:00.000Z')
  assert.equal(
    content,
    `![Psalms](https://assets.the-rn.info/psalms.jpg)

**Mix** by **[DJ STUXNET](/project/canonical/)**
Intertext · Digital

[Listen & Download](/music/dj-stuxnet/psalms/)

## Tracklist

1. One (3:45)
2. Two (1:03:45)
3. Three

## Notes

<p>Notes.</p>

## Credits

<p>Credits.</p>`
  )
})

test('an unknown month and day become January 1st', () => {
  const { file } = getReleasePost({ ...release, released: '02006-??-??' }, 'x')
  assert.equal(file, '2006-01-01-psalms.md')
})

test('empty sections are left out', () => {
  const { content } = getReleasePost(
    { ...release, tracks: undefined, notes: '', credits: undefined },
    'x'
  )
  assert.doesNotMatch(content, /##/)
})

test('the Edit link points at a file in this repository', () => {
  const { editPath } = getReleasePost(release, 'x').data
  assert.ok(fs.existsSync(new URL(`../${editPath}`, import.meta.url)))
})
