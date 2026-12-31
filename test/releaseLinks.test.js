import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getSameAs } from '../lib/releaseLinks.js'

const release = (id, ...streams) => ({
  id,
  streams: streams.map(([platform, url]) => ({ platform, url })),
})

test('getSameAs links the album: no tracking, YouTube as a playlist', () => {
  const album = release(
    'a',
    ['Spotify', 'https://open.spotify.com/album/abc?si=xyz'],
    ['YouTube', 'https://www.youtube.com/watch?v=vid&list=OLAK5uy_a']
  )
  assert.deepEqual(getSameAs(album, [album]), [
    'https://open.spotify.com/album/abc',
    'https://www.youtube.com/playlist?list=OLAK5uy_a',
  ])
})

test('getSameAs leaves out links that are not to an album', () => {
  const album = release(
    'a',
    ['Direct', 'https://stuxnet.me'],
    ['Deezer', 'https://www.deezer.com/us/artist/1'],
    ['YouTube', 'https://www.youtube.com/watch?v=vid']
  )
  assert.equal(getSameAs(album, [album]), undefined)
})

test('getSameAs leaves out a link that another release also has', () => {
  const a = release(
    'a',
    ['Deezer', 'https://www.deezer.com/us/album/1'],
    ['YouTube', 'https://www.youtube.com/watch?v=one&list=L'],
    ['Bandcamp', 'https://a.bandcamp.com/album/demo']
  )
  const b = release(
    'b',
    ['Deezer', 'https://www.deezer.com/album/1'],
    ['YouTube', 'https://www.youtube.com/playlist?list=L'],
    ['Bandcamp', 'https://b.bandcamp.com/album/demo']
  )
  assert.deepEqual(getSameAs(a, [a, b]), ['https://a.bandcamp.com/album/demo'])
})

test('getSameAs is undefined without streams', () => {
  assert.equal(getSameAs({ id: 'a' }, []), undefined)
})
