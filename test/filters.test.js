import { test } from 'node:test'
import assert from 'node:assert/strict'
import configure, { getCanonicalProjectSlug } from '../eleventy.config.js'
import { assetVersion } from '../lib/assetVersion.js'

// Run the real config against a stub that records each filter and shortcode.
// Every other config call (plugins, collections, passthrough copies) is a
// no-op.
const filters = {}
const shortcodes = {}
const recorders = { addFilter: filters, addShortcode: shortcodes }
const stubConfig = new Proxy(
  {},
  {
    get: (_, key) =>
      recorders[key]
        ? (name, fn) => {
            recorders[key][name] = fn
          }
        : () => {},
  }
)
await configure(stubConfig)

test('date filters use UTC near a year boundary', () => {
  // Frontmatter `date: 2025-12-31` is midnight UTC. A local-time formatter in
  // a timezone west of UTC (see the TZ in the test script) shows December 30.
  const date = new Date('2025-12-31T00:00:00Z')
  assert.equal(filters.dateToUTCFull(date), 'December 31, 02025')
  assert.equal(filters.dateToUTCYear(date), '02025')
  assert.equal(filters.dateToUTCISO(date), '2025-12-31')

  const newYear = new Date('2026-01-01T00:00:00Z')
  assert.equal(filters.dateToUTCYear(newYear), '02026')
})

test('date filters accept Long Now strings', () => {
  assert.equal(filters.dateToUTCFull('02025-11-18'), 'November 18, 02025')
  assert.equal(filters.dateToUTCISO('02025-11-18'), '2025-11-18')
})

test('date filters accept partial dates', () => {
  assert.equal(filters.dateToUTCFull('02006-??-??'), '02006')
  assert.equal(filters.dateToUTCYear('02006-??-??'), '02006')
  assert.equal(filters.dateToUTCISO('02006-??-??'), '2006')
})

test('date filters return an empty string for invalid dates', () => {
  assert.equal(filters.dateToUTCFull('not a date'), '')
  assert.equal(filters.dateToUTCYear(new Date('invalid')), '')
})

test('padIndex and formatTrackLength', () => {
  assert.equal(filters.padIndex(1), '01')
  assert.equal(filters.padIndex(12), '12')
  assert.equal(filters.formatTrackLength('00:03:13'), '03:13')
  assert.equal(filters.formatTrackLength('01:03:13'), '01:03:13')
})

test('linkify wraps bare URLs once and keeps trailing punctuation outside', () => {
  const out = filters.linkify('See https://example.com.')
  assert.match(
    out,
    /<a href="https:\/\/example\.com" [^>]*>https:\/\/example\.com<\/a>\.$/
  )

  const linked = '<a href="https://example.com">https://example.com</a>'
  assert.equal(filters.linkify(linked), linked)
})

test('extractExcerpt strips tags, decodes entities, and truncates on a word', () => {
  assert.equal(
    filters.extractExcerpt('<p>Tom &amp; Jerry&#39;s</p>'),
    "Tom & Jerry's"
  )
  const long = 'word '.repeat(50)
  const excerpt = filters.extractExcerpt(long, 20)
  assert.equal(excerpt, 'word word word word...')
})

test('toAbsoluteUrl and convertHtmlToAbsoluteUrls', () => {
  assert.equal(
    filters.toAbsoluteUrl('/images/x.png', 'https://nor.the-rn.info/rm_ation/'),
    'https://nor.the-rn.info/rm_ation/images/x.png'
  )
  assert.equal(
    filters.toAbsoluteUrl('https://a.b/c', 'https://x.y/'),
    'https://a.b/c'
  )

  const html = filters.convertHtmlToAbsoluteUrls(
    '<img src="/images/x.png" srcset="/a.png 1x, /b.png 2x"><a href="#top">t</a>',
    'https://nor.the-rn.info/rm_ation/blog/'
  )
  assert.match(
    html,
    /src="https:\/\/nor\.the-rn\.info\/rm_ation\/images\/x\.png"/
  )
  assert.match(
    html,
    /srcset="https:\/\/nor\.the-rn\.info\/rm_ation\/a\.png 1x, https:\/\/nor\.the-rn\.info\/rm_ation\/b\.png 2x"/
  )
  assert.match(html, /href="#top"/)
})

test('convertHtmlToAbsoluteUrls resolves relative URLs against the page', () => {
  const html = filters.convertHtmlToAbsoluteUrls(
    '<a href="next/">n</a><a href="../about/">a</a><a href="mailto:x@y.z">m</a>',
    'https://nor.the-rn.info/rm_ation/blog/'
  )
  assert.equal(
    html,
    '<a href="https://nor.the-rn.info/rm_ation/blog/next/">n</a>' +
      '<a href="https://nor.the-rn.info/rm_ation/about/">a</a>' +
      '<a href="mailto:x@y.z">m</a>'
  )
})

test('extractFirstImage returns the first src, or null', () => {
  assert.equal(
    filters.extractFirstImage(
      '<p>x</p><img alt="" src="/a.jpg"><img src="/b.jpg">'
    ),
    '/a.jpg'
  )
  assert.equal(filters.extractFirstImage("<IMG SRC='/c.png'>"), '/c.png')
  assert.equal(filters.extractFirstImage('<p>No image.</p>'), null)
  assert.equal(filters.extractFirstImage(undefined), null)
})

test('dateToRfc822Utc formats in UTC for the feed', () => {
  // Midnight UTC is still the day before in the test's time zone.
  assert.equal(
    filters.dateToRfc822Utc(new Date('2026-01-01T00:00:00Z')),
    'Thu, 01 Jan 2026 00:00:00 GMT'
  )
})

test('markdown marks remote images eleventy:ignore and leaves local ones for imagesPlugin', () => {
  const remote = filters.markdown('![Cover](https://assets.the-rn.info/c.jpg)')
  assert.match(
    remote,
    /<img src="https:\/\/assets\.the-rn\.info\/c\.jpg" alt="Cover" eleventy:ignore="">/
  )
  const local = filters.markdown('![Photo](/images/photo.jpg)')
  assert.match(local, /<img src="\/images\/photo\.jpg" alt="Photo">/)
})

test('getTitle appends the site title, except to the site title itself', () => {
  assert.equal(shortcodes.getTitle('Music'), 'Music | Northern Information')
  assert.equal(
    shortcodes.getTitle('Northern Information'),
    'Northern Information'
  )
  assert.equal(shortcodes.getTitle(''), 'Northern Information')
  assert.equal(shortcodes.getTitle(undefined), 'Northern Information')
})

test('assetVersion hashes the files, and a missing file fails except under the dev server', () => {
  const mode = process.env.ELEVENTY_RUN_MODE
  try {
    assert.equal(
      shortcodes.assetVersion('package.json'),
      assetVersion('package.json')
    )

    process.env.ELEVENTY_RUN_MODE = 'build'
    assert.throws(() => shortcodes.assetVersion('missing.css'), {
      code: 'ENOENT',
    })

    // The dev server starts Tailwind and Eleventy at once, so the CSS may not
    // exist yet.
    process.env.ELEVENTY_RUN_MODE = 'serve'
    assert.equal(shortcodes.assetVersion('missing.css'), 'dev')
  } finally {
    if (mode === undefined) delete process.env.ELEVENTY_RUN_MODE
    else process.env.ELEVENTY_RUN_MODE = mode
  }
})

test('getCanonicalProjectSlug maps an alias and keeps an unknown slug', () => {
  assert.equal(
    getCanonicalProjectSlug(
      'tyler-etters-and-the-northern-information-movement'
    ),
    'northern-information'
  )
  assert.equal(getCanonicalProjectSlug('stuxnet'), 'stuxnet')
  assert.equal(getCanonicalProjectSlug('not-a-project'), 'not-a-project')
})

test('imageMimeType', () => {
  assert.equal(filters.imageMimeType('/x/y.JPG?v=1'), 'image/jpeg')
  assert.equal(filters.imageMimeType('/x/y.webp'), 'image/webp')
  assert.equal(filters.imageMimeType('/x/y'), 'application/octet-stream')
})

test('jsonLd escapes < so a value cannot close the script element', () => {
  assert.equal(
    filters.jsonLd({ name: '</script><b>' }),
    '{"name":"\\u003c/script>\\u003cb>"}'
  )
  assert.equal(filters.jsonLd(null), '')
})

test('structuredData builds MusicAlbum, MusicGroup and BlogPosting', () => {
  const album = filters.structuredData({
    release: {
      title: 'T',
      project: 'P',
      released: '02006-??-??',
      tracks: [{ title: 'one', length: '01:02:03' }],
    },
    url: 'https://x/',
  })
  assert.equal(album['@type'], 'MusicAlbum')
  assert.equal(album.datePublished, '2006')
  assert.equal(album.track[0].duration, 'PT1H2M3S')

  const group = filters.structuredData({ project: { name: 'P', bio: 'b' } })
  assert.equal(group['@type'], 'MusicGroup')
  assert.equal(group.sameAs, undefined)

  const post = filters.structuredData({
    isPost: true,
    title: 'T',
    date: new Date('2025-12-31T00:00:00Z'),
  })
  assert.equal(post['@type'], 'BlogPosting')
  assert.equal(post.datePublished, '2025-12-31')

  assert.equal(filters.structuredData({}), null)
})

test('securityTxtExpires is under a year away, in whole seconds', () => {
  assert.equal(
    filters.securityTxtExpires('2026-11-13T21:01:40.470Z'),
    '2027-11-12T21:01:40Z'
  )
})

test('replaceLast', () => {
  assert.equal(filters.replaceLast('a/b/c/', '/', ''), 'a/b/c')
})

// Stand-ins for collections.all: only `url` is read.
const pages = (...urls) => urls.map((url) => ({ url }))
const CANONICAL = 'https://nor.the-rn.info/rm_ation/'

test('sitemapUrls: pages only, deduped, sorted, absolute under the prefix', () => {
  const collection = [
    ...pages(
      '/music/',
      '/',
      '/404.html',
      '/music/',
      '/about/',
      // Not pages: feeds and data files, assets, and non-root-relative URLs.
      '/feed.xml',
      '/robots.txt',
      '/data.json',
      '/styles/site.css',
      'music/',
      'https://example.com/'
    ),
    { url: false },
    {},
    null,
  ]
  assert.deepEqual(filters.sitemapUrls(collection, CANONICAL), [
    'https://nor.the-rn.info/rm_ation/',
    'https://nor.the-rn.info/rm_ation/404.html',
    'https://nor.the-rn.info/rm_ation/about/',
    'https://nor.the-rn.info/rm_ation/music/',
  ])
})

test('sitemapUrls: no collection gives no URLs', () => {
  assert.deepEqual(filters.sitemapUrls(undefined, CANONICAL), [])
})

test('sitemapTree: nested directories, with a / only on names that have children', () => {
  const tree = filters.sitemapTree(
    pages(
      '/music/stuxnet/',
      '/',
      '/about/',
      '/2025/12/24/resumption/',
      '/404.html',
      '/music/',
      '/feed.xml'
    )
  )
  assert.deepEqual(tree, {
    name: '/',
    url: '/',
    children: [
      {
        // A directory with no page of its own has no URL.
        name: '2025/',
        url: null,
        children: [
          {
            name: '12/',
            url: null,
            children: [
              {
                name: '24/',
                url: null,
                children: [
                  {
                    name: 'resumption',
                    url: '/2025/12/24/resumption/',
                    children: [],
                  },
                ],
              },
            ],
          },
        ],
      },
      { name: '404.html', url: '/404.html', children: [] },
      { name: 'about', url: '/about/', children: [] },
      {
        name: 'music/',
        url: '/music/',
        children: [{ name: 'stuxnet', url: '/music/stuxnet/', children: [] }],
      },
    ],
  })
})

test('sitemapTree: without a home page the root has no URL', () => {
  assert.deepEqual(filters.sitemapTree(pages('/about/')), {
    name: '/',
    url: null,
    children: [{ name: 'about', url: '/about/', children: [] }],
  })
})

test('string filters pass a non-string through or return a safe value', () => {
  for (const value of [undefined, null, 3]) {
    assert.equal(filters.formatTrackLength(value), value)
    assert.equal(filters.linkify(value), value)
    assert.equal(filters.toAbsoluteUrl(value, CANONICAL), value)
    assert.equal(filters.convertHtmlToAbsoluteUrls(value, CANONICAL), value)
    assert.equal(filters.replaceLast(value, '/', ''), value)
    assert.equal(filters.extractExcerpt(value), '')
  }
  assert.equal(filters.toAbsoluteUrl('', CANONICAL), '')
})

test('a partial date without a year is invalid', () => {
  assert.equal(filters.dateToUTCFull('??-??'), '')
  assert.equal(filters.dateToUTCYear('abcd-??-??'), '')
  assert.equal(filters.dateToUTCISO('??-??'), '')
  assert.equal(filters.dateToUTCISO('not a date'), '')
})

test('linkify leaves a URL without trailing punctuation whole', () => {
  assert.match(
    filters.linkify('See https://example.com/a?b=1 now'),
    /^See <a href="https:\/\/example\.com\/a\?b=1" [^>]*>https:\/\/example\.com\/a\?b=1<\/a> now$/
  )
})

test('extractExcerpt decodes hex entities and keeps unknown ones', () => {
  // &NBSP; is a space (names are case-insensitive), then spaces collapse.
  assert.equal(
    filters.extractExcerpt('It&#x27;s &copy; &NBSP;&#8212; &bogus;'),
    "It's &copy; — &bogus;"
  )
})

test('toAbsoluteUrl joins a relative URL to the base with one slash', () => {
  assert.equal(
    filters.toAbsoluteUrl('images/x.png', 'https://x.y/rm_ation/'),
    'https://x.y/rm_ation/images/x.png'
  )
})

test('replaceLast leaves a string without the search text unchanged', () => {
  assert.equal(filters.replaceLast('abc', '/', ''), 'abc')
})

test('markdown handles an image with no src', () => {
  assert.match(filters.markdown('![Alt]()'), /<img src="" alt="Alt">/)
})

test('structuredData leaves out what it cannot fill', () => {
  const album = filters.structuredData({
    release: {
      title: 'Untitled',
      project: 'Stuxnet',
      released: 'someday',
      tracks: [
        { title: 'No length' },
        { title: 'Two parts', length: '03:13' },
        { title: 'Not numbers', length: 'aa:bb:cc' },
      ],
    },
  })
  assert.equal(album.datePublished, undefined)
  assert.deepEqual(
    album.track.map((track) => track.duration),
    [undefined, undefined, undefined]
  )
})

test('structuredData names track artists and links a release to its streams', () => {
  const album = filters.structuredData({
    release: {
      id: 'stub',
      title: 'Compilation',
      project: 'Label',
      released: '02020-01-01',
      tracks: [{ title: 'One', artist: 'Guest' }, { title: 'Two' }],
      streams: [
        { platform: 'Bandcamp', url: 'https://label.bandcamp.com/album/stub' },
      ],
    },
  })
  assert.deepEqual(album.track[0].byArtist, {
    '@type': 'MusicGroup',
    name: 'Guest',
  })
  assert.equal(album.track[1].byArtist, undefined)
  assert.deepEqual(album.sameAs, ['https://label.bandcamp.com/album/stub'])
})

test('structuredData links a project to its website with sameAs', () => {
  const group = filters.structuredData({
    project: { name: 'Stuxnet', website: 'https://stuxnet.me' },
  })
  assert.deepEqual(group.sameAs, ['https://stuxnet.me'])
})
