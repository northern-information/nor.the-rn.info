import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IdAttributePlugin } from '@11ty/eleventy'
import { sectionAnchorsPlugin } from '../lib/sectionAnchors.js'
import { render } from './helpers/render.js'

// Registered in the same order as eleventy.config.js: the anchors read the
// ids that IdAttributePlugin assigns.
const renderAnchors = (html) =>
  render(html, (eleventyConfig) => {
    eleventyConfig.addPlugin(IdAttributePlugin)
    eleventyConfig.addPlugin(sectionAnchorsPlugin)
  })

const anchor = (id, label) =>
  `<a class="section-anchor" href="#${id}" aria-label="Link to section: ${label}"></a>`

test('a listed heading is wrapped with a § link after it', async () => {
  const html = await renderAnchors(
    '<article data-section-anchors="h2"><h2>Field Notes</h2></article>'
  )
  assert.equal(
    html,
    `<article><div class="section-heading"><h2 id="field-notes">Field Notes</h2>${anchor('field-notes', 'Field Notes')}</div></article>`
  )
})

test('the anchor uses an id the heading already has', async () => {
  const html = await renderAnchors(
    '<article data-section-anchors="h2"><h2 id="custom">Field Notes</h2></article>'
  )
  assert.match(html, /href="#custom"/)
})

test('every listed tag gets one anchor, other headings get none', async () => {
  const html = await renderAnchors(
    '<article data-section-anchors="h2, h3"><h2>One</h2><h3>Two</h3><h4>Three</h4></article>'
  )
  assert.equal(html.match(/class="section-anchor"/g).length, 2)
  assert.match(html, /href="#one"/)
  assert.match(html, /href="#two"/)
  assert.doesNotMatch(html, /href="#three"/)
})

test('headings outside the container are left alone', async () => {
  const html = await renderAnchors(
    '<h2>Outside</h2><section data-section-anchors="h2"><h2>Inside</h2></section>'
  )
  assert.equal(html.match(/class="section-anchor"/g).length, 1)
  assert.match(html, /href="#inside"/)
})

test('the label is the heading text with whitespace collapsed', async () => {
  const html = await renderAnchors(
    '<article data-section-anchors="h2"><h2 id="x">The   <em>Long</em>\n  Now</h2></article>'
  )
  assert.match(html, /aria-label="Link to section: The Long Now"/)
})

test('an empty heading with an id still gets its anchor', async () => {
  const html = await renderAnchors(
    '<article data-section-anchors="h2"><h2 id="blank"></h2></article>'
  )
  assert.match(html, /href="#blank" aria-label="Link to section: "/)
})

test('the data attribute is removed from the output', async () => {
  const html = await renderAnchors(
    '<article data-section-anchors="h2"><p>No headings.</p></article>'
  )
  assert.equal(html, '<article><p>No headings.</p></article>')
})

test('a listed heading without an id gets no anchor', async () => {
  const html = '<article data-section-anchors="h2"><h2>One</h2></article>'
  const out = await render(html, (eleventyConfig) =>
    eleventyConfig.addPlugin(sectionAnchorsPlugin)
  )
  assert.equal(out, '<article><h2>One</h2></article>')
})
