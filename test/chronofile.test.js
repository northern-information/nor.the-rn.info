import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildChronofile } from '../lib/chronofile.js'
import chronofile from '../src/data/chronofile.js'
import endeavors from '../src/data/endeavors.js'
import playlists from '../src/data/playlists.js'
import resources from '../src/data/resources.js'

test('entries are grouped by start year, newest first', () => {
  const years = buildChronofile({
    endeavors: [
      { title: 'Long', type: 'Label', dates: '02005 - 02017' },
      { title: 'Short', type: 'Game', dates: '02015' },
    ],
    playlists: [
      { title: 'My Life In Playlists: 2015', tracks: [] },
      { title: 'No Year', year: '02025', tracks: [] },
    ],
    resources: [{ title: 'Zip', year: '02005' }],
  })
  assert.deepEqual(
    years.map(({ year, entries }) => [
      year,
      entries.map(({ title, type, range }) => [title, type, range]),
    ]),
    [
      ['02025', [['No Year', 'Playlist', undefined]]],
      [
        '02015',
        [
          ['Short', 'Game', undefined],
          ['My Life In Playlists: 2015', 'Playlist', undefined],
        ],
      ],
      [
        '02005',
        [
          ['Long', 'Label', '02005 - 02017'],
          ['Zip', 'File', undefined],
        ],
      ],
    ]
  )
})

test('every entry on the site has a Long Now year and a type', () => {
  const entries = chronofile.flatMap((group) => group.entries)
  assert.equal(
    entries.length,
    endeavors.length + playlists.length + resources.length
  )
  for (const { title, year, type } of entries) {
    assert.match(String(year), /^0\d{4}$/, title)
    assert.ok(type, title)
  }
})
