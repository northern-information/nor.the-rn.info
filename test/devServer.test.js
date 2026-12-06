import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import configure from '../eleventy.config.js'
import { imagesPlugin } from '../lib/images.js'

// Record the config calls the dev server setup makes. Every other call is a
// no-op (same approach as filters.test.js).
const run = async (env) => {
  const saved = { ...process.env }
  Object.assign(process.env, env)
  const calls = {
    plugins: [],
    passthrough: [],
    passthroughBehavior: [],
    serverOptions: [],
  }
  const record = {
    addPlugin: (plugin, options) => calls.plugins.push([plugin, options]),
    addPassthroughCopy: (copy) => calls.passthrough.push(copy),
    setServerPassthroughCopyBehavior: (behavior) =>
      calls.passthroughBehavior.push(behavior),
    setServerOptions: (options) => calls.serverOptions.push(options),
  }
  const stubConfig = new Proxy(
    {},
    { get: (_, key) => record[key] ?? (() => {}) }
  )
  try {
    await configure(stubConfig)
  } finally {
    process.env = saved
  }
  return calls
}

const imagesOptions = (calls) =>
  calls.plugins.find(([plugin]) => plugin === imagesPlugin)[1]

const serve = await run({ ELEVENTY_RUN_MODE: 'serve' })
const [middleware] = serve.serverOptions[0].middleware

// The middleware checks src/images/ and src/img-optimized/ relative to the
// working directory, so the tests run in a temp directory with two files.
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-server-test-'))
fs.mkdirSync(path.join(workDir, 'src/images'), { recursive: true })
fs.mkdirSync(path.join(workDir, 'src/img-optimized'), { recursive: true })
fs.writeFileSync(path.join(workDir, 'src/images/local photo.jpg'), '')
fs.writeFileSync(path.join(workDir, 'src/img-optimized/abc-400.webp'), '')
process.chdir(workDir)

// Run the middleware on a request URL. Returns 'next' when it passes the
// request on, or the redirect it sends.
const request = (url) => {
  let result = null
  const res = {
    writeHead: (status, headers) => {
      result = { status, location: headers.Location }
    },
    end: () => {},
  }
  middleware({ url }, res, () => {
    result = 'next'
  })
  return result
}

test('a production build reads only the manifest and adds no dev server setup', async () => {
  const build = await run({ ELEVENTY_RUN_MODE: 'build', IMAGES_PROCESS: '' })
  assert.deepEqual(imagesOptions(build), { process: false })
  assert.deepEqual(build.serverOptions, [])
  assert.deepEqual(build.passthroughBehavior, [])
  assert.ok(
    !build.passthrough.some(
      (copy) => typeof copy === 'object' && 'src/images' in copy
    )
  )
})

test('npm run images processes local files without the dev server setup', async () => {
  const images = await run({ ELEVENTY_RUN_MODE: 'build', IMAGES_PROCESS: '1' })
  assert.deepEqual(imagesOptions(images), { process: true })
  assert.deepEqual(images.serverOptions, [])
})

test('the dev server processes local images and serves them in place', () => {
  assert.deepEqual(imagesOptions(serve), { process: true })
  assert.deepEqual(serve.passthroughBehavior, ['passthrough'])
  assert.deepEqual(serve.passthrough.slice(0, 2), [
    { 'src/images': '/images/' },
    { 'src/img-optimized': '/img-optimized/' },
  ])
})

test('a local image, prefixed or not, is served from disk', () => {
  // Passing a request on also means "not an image path", so each case also
  // checks that the same path with a file that is not on disk redirects.
  for (const [url, file] of [
    ['/rm_ation/images/local%20photo.jpg', 'local%20photo.jpg'],
    ['/images/local%20photo.jpg', 'local%20photo.jpg'],
    ['/rm_ation/img-optimized/abc-400.webp?v=1', 'abc-400.webp'],
    ['/img-optimized/abc-400.webp#top', 'abc-400.webp'],
  ]) {
    assert.equal(request(url), 'next', url)
    assert.equal(request(url.replace(file, 'gone.jpg')).status, 302, url)
  }
})

test('a missing image redirects to R2 with its encoded name and no query', () => {
  assert.deepEqual(request('/rm_ation/images/missing%20one.jpg?v=1'), {
    status: 302,
    location: 'https://assets.the-rn.info/site/images/missing%20one.jpg',
  })
  assert.deepEqual(request('/img-optimized/def-800.avif'), {
    status: 302,
    location: 'https://assets.the-rn.info/site/img-optimized/def-800.avif',
  })
})

test('other paths and malformed names pass through', () => {
  for (const url of [
    '/rm_ation/music/',
    '/rm_ation/scripts/app.js',
    '/imagesfoo/a.jpg',
    '/rm_ation/images/bad%E0.jpg',
  ]) {
    assert.equal(request(url), 'next', url)
  }
})
