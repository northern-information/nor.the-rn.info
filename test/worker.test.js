import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'

// ASSETS echoes the path it got, so a test can see what the Worker forwarded.
const env = {
  ASSETS: {
    fetch: async (request) =>
      new Response(new URL(request.url).pathname, { status: 200 }),
  },
}

const get = (url) => worker.fetch(new Request(url), env, {})

const redirect = async (url) => {
  const response = await get(url)
  return [response.status, response.headers.get('Location')]
}

test('plain HTTP on the canonical host redirects to HTTPS in one hop', async () => {
  assert.deepEqual(await redirect('http://nor.the-rn.info/rm_ation/music/'), [
    301,
    'https://nor.the-rn.info/rm_ation/music/',
  ])
  assert.deepEqual(
    await redirect('http://nor.the-rn.info/.well-known/security.txt'),
    [301, 'https://nor.the-rn.info/.well-known/security.txt']
  )
})

test('alias hosts redirect to HTTPS on the canonical host', async () => {
  for (const host of ['the-rn.info', 'www.the-rn.info']) {
    for (const scheme of ['http', 'https']) {
      assert.deepEqual(await redirect(`${scheme}://${host}/about/`), [
        301,
        'https://nor.the-rn.info/rm_ation/about/',
      ])
    }
  }
})

test('HTTPS on the canonical host serves the page', async () => {
  const response = await get('https://nor.the-rn.info/rm_ation/music/')
  assert.equal(response.status, 200)
  assert.equal(await response.text(), '/music/')
})

test('localhost keeps plain HTTP for wrangler dev', async () => {
  const response = await get('http://localhost:8787/rm_ation/music/')
  assert.equal(response.status, 200)
})

test('every response sends HSTS for subdomains and a CSP', async () => {
  const response = await get('http://the-rn.info/')
  assert.equal(
    response.headers.get('Strict-Transport-Security'),
    'max-age=31536000; includeSubDomains'
  )
  assert.match(
    response.headers.get('Content-Security-Policy'),
    /'nonce-[A-Za-z0-9+/]+=*'.*upgrade-insecure-requests/
  )
})

test('the old Sound + Process URL redirects to the new one', async () => {
  for (const path of ['sound-+-process/', 'sound-%2B-process/']) {
    assert.deepEqual(
      await redirect(`https://nor.the-rn.info/rm_ation/2022/12/30/${path}`),
      [301, 'https://nor.the-rn.info/rm_ation/2022/12/30/sound-and-process/']
    )
  }
})

test('the old Data Gardens URL redirects to the Chronofile', async () => {
  for (const path of ['garden', 'garden/']) {
    assert.deepEqual(
      await redirect(`https://nor.the-rn.info/rm_ation/${path}`),
      [301, 'https://nor.the-rn.info/rm_ation/chronofile/']
    )
  }
})

test('security.txt at the host root is served from /security.txt', async () => {
  const response = await get('https://nor.the-rn.info/.well-known/security.txt')
  assert.equal(response.status, 200)
  assert.equal(await response.text(), '/security.txt')
})

test('the bare prefix redirects to its directory form', async () => {
  assert.deepEqual(await redirect('https://nor.the-rn.info/rm_ation'), [
    301,
    'https://nor.the-rn.info/rm_ation/',
  ])
})

test('an unprefixed path redirects to the prefixed one, keeping the query', async () => {
  assert.deepEqual(await redirect('https://nor.the-rn.info/music/?a=1'), [
    301,
    'https://nor.the-rn.info/rm_ation/music/?a=1',
  ])
})

// ASSETS answers with whatever status and headers a test gives it.
const assetsEnv = (status, headers = {}) => ({
  ASSETS: { fetch: async () => new Response('', { status, headers }) },
})

const getWith = (url, testEnv) => worker.fetch(new Request(url), testEnv, {})

test('versioned URLs and fonts are cached for a year', async () => {
  for (const path of ['scripts/app.js?ver=abc123', 'fonts/font.woff2']) {
    const response = await getWith(
      `https://nor.the-rn.info/rm_ation/${path}`,
      assetsEnv(200, { 'Cache-Control': 'max-age=0, must-revalidate' })
    )
    assert.equal(
      response.headers.get('Cache-Control'),
      'public, max-age=31536000, immutable'
    )
  }
})

test('unversioned files and failed responses keep the ASSETS Cache-Control', async () => {
  const cases = [
    ['scripts/app.js', 200],
    ['scripts/app.js?ver=abc123', 404],
  ]
  for (const [path, status] of cases) {
    const response = await getWith(
      `https://nor.the-rn.info/rm_ation/${path}`,
      assetsEnv(status, { 'Cache-Control': 'max-age=0, must-revalidate' })
    )
    assert.equal(
      response.headers.get('Cache-Control'),
      'max-age=0, must-revalidate'
    )
  }
})

test('an ASSETS redirect gets the prefix so the client takes one hop', async () => {
  const response = await getWith(
    'https://nor.the-rn.info/rm_ation/about',
    assetsEnv(307, { Location: '/about/' })
  )
  assert.equal(response.status, 307)
  assert.equal(
    response.headers.get('Location'),
    'https://nor.the-rn.info/rm_ation/about/'
  )
})

test('an ASSETS redirect off-site or already prefixed is left alone', async () => {
  for (const location of [
    'https://example.com/about/',
    'https://nor.the-rn.info/rm_ation/about/',
  ]) {
    const response = await getWith(
      'https://nor.the-rn.info/rm_ation/about',
      assetsEnv(307, { Location: location })
    )
    assert.equal(response.headers.get('Location'), location)
  }
})

// Images come from the IMAGES R2 binding through caches.default, which Node
// does not have. Each test gets a fresh cache, bucket and waitUntil list.
const ETAG = '"etag-1"'

const imageHarness = (objects = {}, httpMetadata = {}) => {
  const cache = new Map()
  globalThis.caches = {
    default: {
      match: async (request) => cache.get(request.url)?.clone(),
      put: async (request, response) => {
        cache.set(request.url, response)
      },
    },
  }
  const gets = []
  const pending = []
  const imageEnv = {
    ...env,
    IMAGES: {
      get: async (key) => {
        gets.push(key)
        if (!(key in objects)) return null
        return {
          body: objects[key],
          httpEtag: ETAG,
          writeHttpMetadata: (headers) => {
            headers.set('Content-Type', 'image/jpeg')
            for (const [name, value] of Object.entries(httpMetadata)) {
              headers.set(name, value)
            }
          },
        }
      },
    },
  }
  const fetchImage = async (url, init) => {
    const response = await worker.fetch(new Request(url, init), imageEnv, {
      waitUntil: (promise) => pending.push(promise),
    })
    await Promise.all(pending)
    return response
  }
  return { fetchImage, gets, cache }
}

const IMAGE_URL = 'https://nor.the-rn.info/rm_ation/images/photo.jpg'

test('an image is served from R2 with its metadata, ETag and a default max-age', async () => {
  const { fetchImage, gets } = imageHarness({ 'site/images/photo.jpg': 'jpeg' })
  const response = await fetchImage(IMAGE_URL)
  assert.equal(response.status, 200)
  assert.equal(await response.text(), 'jpeg')
  assert.equal(response.headers.get('Content-Type'), 'image/jpeg')
  assert.equal(response.headers.get('ETag'), ETAG)
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400')
  assert.ok(response.headers.get('Content-Security-Policy'))
  assert.deepEqual(gets, ['site/images/photo.jpg'])
})

test('an object with its own Cache-Control keeps it', async () => {
  const { fetchImage } = imageHarness(
    { 'site/images/photo.jpg': 'jpeg' },
    { 'Cache-Control': 'public, max-age=60' }
  )
  const response = await fetchImage(IMAGE_URL)
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=60')
})

test('optimized images and encoded names map to their R2 keys', async () => {
  const { fetchImage, gets } = imageHarness({
    'site/img-optimized/a b.webp': 'webp',
  })
  const response = await fetchImage(
    'https://nor.the-rn.info/rm_ation/img-optimized/a%20b.webp'
  )
  assert.equal(await response.text(), 'webp')
  assert.deepEqual(gets, ['site/img-optimized/a b.webp'])
})

test('a cached image is served without reading R2 again', async () => {
  const { fetchImage, gets, cache } = imageHarness({
    'site/images/photo.jpg': 'jpeg',
  })
  await fetchImage(IMAGE_URL)
  assert.ok(cache.has(IMAGE_URL))
  const response = await fetchImage(IMAGE_URL)
  assert.equal(await response.text(), 'jpeg')
  assert.equal(gets.length, 1)
})

test('HEAD returns the image headers without a body, from the GET cache entry', async () => {
  const { fetchImage, gets } = imageHarness({ 'site/images/photo.jpg': 'jpeg' })
  await fetchImage(IMAGE_URL)
  const response = await fetchImage(IMAGE_URL, { method: 'HEAD' })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('ETag'), ETAG)
  assert.equal(await response.text(), '')
  assert.equal(gets.length, 1)
})

test('a matching If-None-Match gets a 304', async () => {
  const { fetchImage } = imageHarness({ 'site/images/photo.jpg': 'jpeg' })
  const response = await fetchImage(IMAGE_URL, {
    headers: { 'If-None-Match': ETAG },
  })
  assert.equal(response.status, 304)
  assert.equal(response.headers.get('ETag'), ETAG)
})

test('methods other than GET and HEAD get a 405', async () => {
  const { fetchImage, gets } = imageHarness({ 'site/images/photo.jpg': 'jpeg' })
  const response = await fetchImage(IMAGE_URL, { method: 'POST' })
  assert.equal(response.status, 405)
  assert.equal(response.headers.get('Allow'), 'GET, HEAD')
  assert.equal(gets.length, 0)
})

test('a missing or malformed image name falls through to ASSETS', async () => {
  const { fetchImage, gets } = imageHarness()
  const missing = await fetchImage(IMAGE_URL)
  assert.equal(await missing.text(), '/images/photo.jpg')
  assert.deepEqual(gets, ['site/images/photo.jpg'])

  const malformed = await fetchImage(
    'https://nor.the-rn.info/rm_ation/images/bad%E0.jpg'
  )
  assert.equal(await malformed.text(), '/images/bad%E0.jpg')
  assert.equal(gets.length, 1)
})
