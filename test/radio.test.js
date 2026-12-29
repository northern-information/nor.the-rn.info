import { test } from 'node:test'
import assert from 'node:assert/strict'
import discography from '@tyleretters/discography'
import { buildRadio } from '../lib/radio.js'
import { drift, onAir, upcoming } from '../src/scripts/radio.js'

const release = (title, type, lengths) => ({
  title,
  type,
  project: 'P',
  project_slug: 'p',
  release_slug: title.toLowerCase(),
  cover_url: 'cover.jpg',
  tracks: lengths.map((length, i) => ({
    title: `${title} ${i + 1}`,
    length,
    mp3_url: `${title}-${i + 1}.mp3`,
  })),
})

const shape = ({ duration, shows }) => [
  duration,
  shows
    .map(({ title, tracks }) => [title, tracks.length])
    .sort(([a], [b]) => a.localeCompare(b)),
]

test('mixes and records get a channel each, and a mix has a show per part', () => {
  const silent = release('Silent', 'LP', ['00:01:00'])
  silent.tracks[0].mp3_url = undefined
  const [mixes, records] = buildRadio([
    release('Mix', 'Mix', ['01:00:00', '00:30:00']),
    release('Album', 'LP', ['00:01:00', '00:02:05']),
    silent,
  ])
  assert.deepEqual(shape(mixes), [
    5400,
    [
      ['Mix 1', 1],
      ['Mix 2', 1],
    ],
  ])
  assert.deepEqual(shape(records), [185, [['Album', 2]]])
  assert.deepEqual(
    records.shows[0].tracks.map(({ start }) => start),
    [0, 60]
  )
})

test('every MP3 in the discography is on air once, with a length', () => {
  const tracks = buildRadio(discography).flatMap(({ shows }) =>
    shows.flatMap((show) => show.tracks)
  )
  const expected = discography.flatMap((r) =>
    r.tracks.filter((track) => track.mp3_url)
  )
  assert.equal(new Set(tracks.map(({ src }) => src)).size, expected.length)
  assert.deepEqual(
    tracks.filter(({ duration }) => !(duration > 0)),
    []
  )
  // The player shows titles as text, so an entity would show as typed.
  assert.deepEqual(
    tracks.filter(({ title }) => /&#?\w+;/.test(title)),
    []
  )
})

const channel = {
  duration: 100,
  shows: [
    {
      title: 'A',
      start: 0,
      tracks: [
        { title: 'A1', start: 0, duration: 10 },
        { title: 'A2', start: 10, duration: 30 },
      ],
    },
    {
      title: 'B',
      start: 40,
      tracks: [{ title: 'B1', start: 40, duration: 60 }],
    },
  ],
}

test('onAir finds the track for the clock, and the loop repeats', () => {
  const at = (seconds) => {
    const { show, track, offset } = onAir(channel, seconds * 1000)
    return [show.title, track.title, offset]
  }
  assert.deepEqual(at(0), ['A', 'A1', 0])
  assert.deepEqual(at(10), ['A', 'A2', 0])
  assert.deepEqual(at(99), ['B', 'B1', 59])
  assert.deepEqual(at(1015), ['A', 'A2', 5])
})

test('upcoming starts with the show on air and wraps around the loop', () => {
  assert.deepEqual(
    upcoming(channel, 50_000, 100 / 3600).map(({ show, start, end }) => [
      show.title,
      start,
      end,
    ]),
    [
      ['B', 40_000, 100_000],
      ['A', 100_000, 140_000],
      ['B', 140_000, 200_000],
    ]
  )
})

test('drift is signed and takes the short way around the loop', () => {
  assert.equal(drift(channel, 20, 25_000), 5)
  assert.equal(drift(channel, 25, 20_000), -5)
  assert.equal(drift(channel, 98, 103_000), 5)
  assert.equal(drift(channel, 3, 98_000), -5)
})
