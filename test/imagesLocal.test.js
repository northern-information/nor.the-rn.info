import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// sharp comes with @11ty/eleventy-img. It makes the source images here,
// because check:repo keeps image files out of git.
import sharp from 'sharp'
import { imagesPlugin } from '../lib/images.js'
import { render } from './helpers/render.js'

// imagesPlugin reads src/images/ and writes src/img-optimized/ and
// images.manifest.json relative to the working directory.
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'images-local-test-'))
process.chdir(workDir)
fs.mkdirSync('src/images', { recursive: true })

const solid = (width, height, background) =>
  sharp({ create: { width, height, channels: 3, background } })

await solid(1000, 500, { r: 200, g: 40, b: 40 })
  .png()
  .toFile('src/images/photo.png')
await sharp(
  [
    await solid(300, 200, { r: 255, g: 0, b: 0 }).png().toBuffer(),
    await solid(300, 200, { r: 0, g: 0, b: 255 }).png().toBuffer(),
  ],
  { join: { animated: true } }
)
  .gif()
  .toFile('src/images/anim.gif')
fs.writeFileSync('src/images/.DS_Store', '')

const KEPT = {
  webp: [{ width: 400, height: 300, url: '/img-optimized/kept-400.webp' }],
}
const MANIFEST = {
  originals: ['remote-only.jpg'],
  images: {
    '/images/remote-only.jpg': KEPT,
    '/images/unused.jpg': KEPT,
  },
}

// Every test starts from the same manifest. Derivatives stay: eleventy-img
// remembers for the whole process which images it made and which directories
// it created, so it would not write them again.
beforeEach(() => {
  fs.writeFileSync('images.manifest.json', JSON.stringify(MANIFEST))
})

const readManifestFile = () =>
  JSON.parse(fs.readFileSync('images.manifest.json', 'utf8'))

const renderLocal = (html, options) =>
  render(
    html,
    (eleventyConfig) =>
      eleventyConfig.addPlugin(imagesPlugin, { process: true }),
    options
  )

const derivative = (url) => path.join('src', url)

test('a local image is processed into derivatives and rendered from them', async () => {
  const html = await renderLocal('<img src="/images/photo.png" alt="Photo">')
  const { images } = readManifestFile()
  const metadata = images['/images/photo.png']

  // IMAGE_OPTIONS: avif, webp and the source format, at 400, 800 and the
  // source width (1600 is wider than the source).
  assert.deepEqual(Object.keys(metadata), ['avif', 'webp', 'png'])
  for (const entries of Object.values(metadata)) {
    assert.deepEqual(
      entries.map(({ width, height }) => [width, height]),
      [
        [400, 200],
        [800, 400],
        [1000, 500],
      ]
    )
    for (const entry of entries) {
      // Only what cannot be derived goes in the manifest: no local paths.
      assert.deepEqual(Object.keys(entry), ['width', 'height', 'url'])
      assert.match(entry.url, /^\/img-optimized\/[\w-]+-\d+\.(avif|webp|png)$/)
      assert.ok(fs.existsSync(derivative(entry.url)), entry.url)
    }
  }

  assert.match(html, /^<picture><source type="image\/avif" srcset="/)
  assert.ok(html.includes(`src="${metadata.png[0].url}"`))
  assert.match(html, /alt="Photo" width="1000" height="500"/)
})

test('an animated GIF keeps its frames and gets webp and gif only', async () => {
  await renderLocal('<img src="/images/anim.gif" alt="" width="300">')
  const metadata = readManifestFile().images['/images/anim.gif|w=300']
  assert.deepEqual(Object.keys(metadata), ['webp', 'gif'])
  for (const [format, [entry]] of Object.entries(metadata)) {
    const info = await sharp(derivative(entry.url), {
      animated: true,
    }).metadata()
    assert.equal(info.pages, 2, format)
  }
})

test('after a build the manifest lists used entries and every original', async () => {
  await renderLocal(
    '<img src="/images/photo.png" alt=""><img src="/images/remote-only.jpg" alt="">'
  )
  const manifest = readManifestFile()
  // Originals: the manifest's own plus the local files, minus dotfiles.
  assert.deepEqual(manifest.originals, [
    'anim.gif',
    'photo.png',
    'remote-only.jpg',
  ])
  // An entry with no local file comes from the old manifest. An entry no page
  // uses falls out.
  assert.deepEqual(Object.keys(manifest.images), [
    '/images/photo.png',
    '/images/remote-only.jpg',
  ])
  assert.deepEqual(manifest.images['/images/remote-only.jpg'], KEPT)
})

test('the dev server processes local images but leaves the manifest alone', async () => {
  const html = await renderLocal('<img src="/images/photo.png" alt="">', {
    runMode: 'serve',
  })
  assert.match(html, /^<picture>/)
  const urls = [...html.matchAll(/\/img-optimized\/[\w-]+\.\w+/g)].map(
    ([url]) => url
  )
  assert.ok(urls.length > 0)
  for (const url of urls) assert.ok(fs.existsSync(derivative(url)), url)
  assert.deepEqual(readManifestFile(), MANIFEST)
})

test('without src/images/ the manifest keeps its originals and only used entries', async () => {
  // A fresh clone before `npm run images:download` has no src/images/.
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'images-empty-test-'))
  process.chdir(empty)
  try {
    fs.writeFileSync('images.manifest.json', JSON.stringify(MANIFEST))
    await renderLocal('<img src="/images/remote-only.jpg" alt="">')
    assert.deepEqual(readManifestFile(), {
      originals: ['remote-only.jpg'],
      images: { '/images/remote-only.jpg': KEPT },
    })
  } finally {
    process.chdir(workDir)
    fs.rmSync(empty, { recursive: true, force: true })
  }
})

test('without process, a local file that is not in the manifest fails the build', async () => {
  await assert.rejects(
    render('<img src="/images/photo.png" alt="">', (eleventyConfig) =>
      eleventyConfig.addPlugin(imagesPlugin)
    ),
    /\/images\/photo\.png is not in images\.manifest\.json/
  )
})
