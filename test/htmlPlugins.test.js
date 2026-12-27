import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// Eleventy's html transformer runs these plugins with @11ty/posthtml-core (a
// dependency of @11ty/eleventy).
import posthtml from '@11ty/posthtml-core'
import { sectionAnchorsPlugin } from '../lib/sectionAnchors.js'
import { deadLinksPlugin } from '../lib/deadLinks.js'

// Register a plugin against a stub config, then run it on `html`.
const transform = async (plugin, options, html, context = {}) => {
  const factories = []
  plugin(
    {
      htmlTransformer: {
        addPosthtmlPlugin: (_, factory) => factories.push(factory),
      },
    },
    options
  )
  const result = await posthtml({
    parser: 'htmlparser2',
    plugins: factories.map((factory) => factory(context)),
  }).process(html)
  return result.html
}

test('section anchors link each listed heading that has an id', async () => {
  const html = await transform(
    sectionAnchorsPlugin,
    undefined,
    '<article data-section-anchors="h2"><h2 id="one">One <em>more</em></h2><h3 id="two">Two</h3><h2>No id</h2></article>'
  )
  assert.equal(
    html,
    '<article><div class="section-heading"><h2 id="one">One <em>more</em></h2><a class="section-anchor" href="#one" aria-label="Link to section: One more"></a></div><h3 id="two">Two</h3><h2>No id</h2></article>'
  )
})

test('section anchors leave headings outside the container alone', async () => {
  const html = '<h2 id="one">One</h2>'
  assert.equal(await transform(sectionAnchorsPlugin, undefined, html), html)
})

test('dead links get a class, a skull button and a popover once', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dead-links-'))
  fs.writeFileSync(
    path.join(rootDir, 'dead-links.json'),
    JSON.stringify({
      'https://gone.example/?a=1&b=2': { status: 404, since: '2026-11-17' },
      'https://nor.the-rn.info/rm_ation/': { status: 404, since: '2026-11-17' },
    })
  )
  const html = await transform(
    deadLinksPlugin,
    { rootDir },
    '<p><a class="x" href="https://gone.example/?a=1&amp;b=2">gone</a> <a href="https://alive.example/">alive</a> <a href="https://nor.the-rn.info/rm_ation/">ours</a></p>',
    { url: '/blog/post/' }
  )
  assert.match(
    html,
    /<a class="x link-dead" href="https:\/\/gone\.example\/\?a=1&amp;b=2">gone<\/a><button type="button" class="link-dead-skull" popovertarget="dead-link-blog-post-1"/
  )
  assert.match(
    html,
    /<span id="dead-link-blog-post-1" popover="" role="tooltip"[^>]*>As of November 17, 02026, this link has rotted\.<\/span>/
  )
  // Not in the file, and never marked: our own URL.
  assert.match(html, /<a href="https:\/\/alive\.example\/">alive<\/a>/)
  assert.match(
    html,
    /<a href="https:\/\/nor\.the-rn\.info\/rm_ation\/">ours<\/a>/
  )
  assert.equal(html.match(/link-dead-skull/g).length, 1)
})
