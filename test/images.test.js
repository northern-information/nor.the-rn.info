import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  fetchPublic,
  getDerivativeUrls,
  getManifestFiles,
  imagesPlugin,
  readManifest,
  R2,
  writeManifest,
} from '../lib/images.js'
import { render } from './helpers/render.js'

const entries = (format, name, widths) =>
  widths.map((width) => ({
    width,
    height: width * 0.75,
    url: `/img-optimized/${name}-${width}.${format}`,
  }))

const MANIFEST = {
  originals: ['photo.jpg'],
  images: {
    '/images/photo.jpg': {
      webp: entries('webp', 'abc', [400, 800]),
      jpeg: entries('jpeg', 'abc', [400, 800]),
    },
    '/images/photo.jpg|w=250': {
      jpeg: entries('jpeg', 'abc', [250]),
    },
    '/images/photo.jpg|w=400,800|f=webp': {
      webp: entries('webp', 'abc', [400, 800]),
    },
  },
}

// imagesPlugin reads images.manifest.json from the working directory, so
// every test in this file runs in a temp directory with the fixture above.
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'images-test-'))
fs.writeFileSync(
  path.join(workDir, 'images.manifest.json'),
  JSON.stringify(MANIFEST)
)
process.chdir(workDir)

const renderImages = (html) =>
  render(html, (eleventyConfig) => eleventyConfig.addPlugin(imagesPlugin))

test('an <img> becomes a <picture> built from the manifest', async () => {
  const html = await renderImages('<img src="/images/photo.jpg" alt="A photo">')
  assert.equal(
    html,
    '<picture>' +
      '<source type="image/webp" srcset="/img-optimized/abc-400.webp 400w, /img-optimized/abc-800.webp 800w" sizes="auto">' +
      '<img loading="lazy" decoding="async" src="/img-optimized/abc-400.jpeg" alt="A photo" width="800" height="600" srcset="/img-optimized/abc-400.jpeg 400w, /img-optimized/abc-800.jpeg 800w" sizes="auto">' +
      '</picture>'
  )
})

test('a numeric width picks the manifest entry for that width', async () => {
  const html = await renderImages(
    '<img src="/images/photo.jpg" alt="" width="250">'
  )
  assert.equal(
    html,
    '<img src="/img-optimized/abc-250.jpeg" alt="" width="250" loading="lazy" decoding="async" height="187.5">'
  )
})

test('eleventy:widths and eleventy:formats pick their own entry and are stripped', async () => {
  // One format renders an <img>, not a <picture>, so the original <img>
  // attributes are merged into the output.
  const html = await renderImages(
    '<img src="/images/photo.jpg" alt="" eleventy:widths="400,800" eleventy:formats="webp" sizes="50vw">'
  )
  assert.match(html, /^<img src="\/img-optimized\/abc-400\.webp"/)
  assert.doesNotMatch(html, /jpeg|eleventy:/)
})

test('eleventy:pictureattr: goes on the <picture> and eleventy:sizes on the image', async () => {
  const html = await renderImages(
    '<img src="/images/photo.jpg" alt="" eleventy:pictureattr:class="wide" eleventy:sizes="50vw">'
  )
  assert.match(html, /^<picture class="wide">/)
  assert.equal(html.match(/sizes="50vw"/g).length, 2)
  assert.doesNotMatch(html, /eleventy:/)
})

test('an existing <picture> keeps its attributes', async () => {
  const html = await renderImages(
    '<picture class="frame"><img src="/images/photo.jpg" alt=""></picture>'
  )
  assert.match(html, /^<picture class="frame"><source type="image\/webp"/)
  assert.equal(html.match(/<picture/g).length, 1)
})

test('an existing <picture> without attributes gets a plain <picture>', async () => {
  const html = await renderImages(
    '<picture><img src="/images/photo.jpg" alt=""></picture>'
  )
  assert.match(html, /^<picture><source type="image\/webp"/)
  assert.equal(html.match(/<picture/g).length, 1)
})

test('an <img> without src fails the build', async () => {
  await assert.rejects(
    renderImages('<img alt="">'),
    /<img src=""> is not under \/images\//
  )
})

test('eleventy:ignore and data: URIs are kept as written, minus eleventy: attributes', async () => {
  const html = await renderImages(
    '<img src="https://assets.the-rn.info/cover.jpg" alt="" eleventy:ignore>' +
      '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="" eleventy:widths="400">'
  )
  assert.equal(
    html,
    '<img src="https://assets.the-rn.info/cover.jpg" alt="">' +
      '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="">'
  )
})

test('an image missing from the manifest fails the build', async () => {
  await assert.rejects(
    renderImages('<img src="/images/missing.jpg" alt="">'),
    /\/images\/missing\.jpg is not in images\.manifest\.json/
  )
})

test('the same file with other widths needs its own manifest entry', async () => {
  await assert.rejects(
    renderImages('<img src="/images/photo.jpg" alt="" width="999">'),
    /is not in images\.manifest\.json/
  )
})

test('an <img> outside /images/ without eleventy:ignore fails the build', async () => {
  await assert.rejects(
    renderImages('<img src="https://example.com/a.jpg" alt="">'),
    /is not under \/images\/\. Add eleventy:ignore/
  )
})

test('loading="eager" without sizes fails the build', async () => {
  await assert.rejects(
    renderImages('<img src="/images/photo.jpg" alt="" loading="eager">'),
    /Missing `sizes` attribute/
  )
})

test('getDerivativeUrls lists every derivative of an entry', () => {
  assert.deepEqual(getDerivativeUrls(MANIFEST.images['/images/photo.jpg']), [
    '/img-optimized/abc-400.webp',
    '/img-optimized/abc-800.webp',
    '/img-optimized/abc-400.jpeg',
    '/img-optimized/abc-800.jpeg',
  ])
})

test('getManifestFiles maps originals and unique derivatives to R2 keys and local paths', () => {
  const files = getManifestFiles(MANIFEST, '/root')
  assert.deepEqual(files[0], {
    url: '/images/photo.jpg',
    isOriginal: true,
    key: 'site/images/photo.jpg',
    file: path.join('/root', 'src/images', 'photo.jpg'),
  })
  assert.deepEqual(files[1], {
    url: '/img-optimized/abc-400.webp',
    isOriginal: false,
    key: 'site/img-optimized/abc-400.webp',
    file: path.join('/root', 'src/img-optimized', 'abc-400.webp'),
  })
  // abc-400.webp and abc-800.webp appear in two entries but once here.
  const urls = files.map((file) => file.url)
  assert.equal(urls.length, new Set(urls).size)
  assert.equal(urls.length, 6)
})

test('writeManifest sorts and dedupes, and readManifest reads it back', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-test-'))
  try {
    writeManifest(
      {
        originals: ['b.jpg', 'a.jpg', 'b.jpg'],
        images: { '/images/b.jpg': {}, '/images/a.jpg': {} },
      },
      dir
    )
    const text = fs.readFileSync(path.join(dir, 'images.manifest.json'), 'utf8')
    assert.ok(text.endsWith('}\n'))
    const manifest = readManifest(dir)
    assert.deepEqual(manifest.originals, ['a.jpg', 'b.jpg'])
    assert.deepEqual(Object.keys(manifest.images), [
      '/images/a.jpg',
      '/images/b.jpg',
    ])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('readManifest returns an empty manifest when there is no file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-test-'))
  try {
    assert.deepEqual(readManifest(dir), { originals: [], images: {} })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('fetchPublic requests the public R2 URL and does not retry a 404', async (t) => {
  const fetchMock = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('', { status: 404 })
  )
  const response = await fetchPublic('/images/photo.jpg', { method: 'HEAD' })
  assert.equal(response.status, 404)
  assert.equal(fetchMock.mock.callCount(), 1)
  const [url, init] = fetchMock.mock.calls[0].arguments
  assert.equal(url, `${R2.PUBLIC_URL}/images/photo.jpg`)
  assert.equal(init.method, 'HEAD')
})

test('fetchPublic retries 5xx responses and network errors, then gives up', async (t) => {
  // The backoff waits are real setTimeout calls; run them at once.
  t.mock.method(globalThis, 'setTimeout', (fn) => {
    fn()
    return 0
  })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    if (calls === 1)
      throw new TypeError('fetch failed', { cause: { code: 'EAI_AGAIN' } })
    return new Response('', { status: 503 })
  })
  const response = await fetchPublic('/images/photo.jpg', {}, 3)
  assert.equal(response.status, 503)
  assert.equal(calls, 3)

  calls = 0
  globalThis.fetch.mock.mockImplementation(async () => {
    calls++
    throw new TypeError('fetch failed', { cause: { code: 'EAI_AGAIN' } })
  })
  await assert.rejects(fetchPublic('/images/photo.jpg', {}, 2), {
    message: '/images/photo.jpg: EAI_AGAIN',
  })
  assert.equal(calls, 2)

  // An error without a cause code, such as the 30 second timeout, reports
  // its message.
  globalThis.fetch.mock.mockImplementation(async () => {
    throw new DOMException('The operation timed out.', 'TimeoutError')
  })
  await assert.rejects(fetchPublic('/images/photo.jpg', {}, 1), {
    message: '/images/photo.jpg: The operation timed out.',
  })
})
