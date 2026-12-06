import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  deadLinksPlugin,
  formatSince,
  isExternalUrl,
  isOwnUrl,
  readDeadLinks,
} from '../lib/deadLinks.js'
import { render } from './helpers/render.js'

test('isOwnUrl: our hosts and GitHub accounts are never marked dead', () => {
  for (const url of [
    'https://nor.the-rn.info/rm_ation/music/',
    'https://dl.the-rn.info/blog/clip.dv',
    'https://assets.the-rn.info/foo.mp3',
    'https://northern-information.github.io/arcologies-docs/',
    'https://tyleretters.github.io/apodcastfornow.com/',
    'https://github.com/tyleretters/discography',
    'https://github.com/Northern-Information/nor.the-rn.info',
  ]) {
    assert.equal(isOwnUrl(url), true, url)
  }
})

test('isOwnUrl: other hosts are not ours', () => {
  for (const url of [
    'https://github.com/monome-community/norns-community',
    'https://notthe-rn.info/',
    'https://norns.community/',
    'not a url',
  ]) {
    assert.equal(isOwnUrl(url), false, url)
  }
})

test('formatSince: Long Now year, UTC', () => {
  assert.equal(formatSince('2026-11-17'), 'November 17, 02026')
  assert.equal(formatSince('2027-01-01'), 'January 01, 02027')
  assert.equal(formatSince('nonsense'), null)
})

test('isExternalUrl: only http and https URLs', () => {
  assert.equal(isExternalUrl('https://example.com/'), true)
  assert.equal(isExternalUrl('HTTP://example.com/'), true)
  for (const url of ['/music/', '#top', 'mailto:a@example.com', 'gemini://x']) {
    assert.equal(isExternalUrl(url), false, url)
  }
})

// Each test gets its own root directory with the dead-links.json it passes.
const withDeadLinks = (deadLinks) => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dead-links-test-'))
  if (deadLinks) {
    fs.writeFileSync(
      path.join(rootDir, 'dead-links.json'),
      JSON.stringify(deadLinks)
    )
  }
  return rootDir
}

const DEAD = {
  'https://dead.example/': { status: 404, since: '2026-11-17' },
  'https://dead.example/?a=1&b=2': { status: 'ENOTFOUND', since: '2026-11-17' },
  'https://other.example/': { status: 410, since: '2027-01-01' },
  'https://nor.the-rn.info/rm_ation/gone/': {
    status: 404,
    since: '2026-11-17',
  },
  'https://bad-date.example/': { status: 404, since: 'nonsense' },
}

const renderDead = (html, deadLinks = DEAD, options) => {
  const rootDir = withDeadLinks(deadLinks)
  return render(
    html,
    (eleventyConfig) => eleventyConfig.addPlugin(deadLinksPlugin, { rootDir }),
    options
  ).finally(() => fs.rmSync(rootDir, { recursive: true, force: true }))
}

test('readDeadLinks reads dead-links.json, or returns {} without one', () => {
  const rootDir = withDeadLinks(DEAD)
  const empty = withDeadLinks()
  try {
    assert.deepEqual(readDeadLinks(rootDir), DEAD)
    assert.deepEqual(readDeadLinks(empty), {})
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
    fs.rmSync(empty, { recursive: true, force: true })
  }
})

test('a dead link gets the class, a ☠ button and a dated popover', async () => {
  const html = await renderDead('<a href="https://dead.example/">Gone</a>')
  assert.equal(
    html,
    '<a href="https://dead.example/" class="link-dead">Gone</a>' +
      '<button type="button" class="link-dead-skull" popovertarget="dead-link-1" popovertargetaction="show" style="anchor-name: --dead-link-1" aria-label="Dead link: show details" data-hover-popover="" data-pagefind-ignore="">☠︎</button>' +
      '<span id="dead-link-1" popover="" role="tooltip" style="position-anchor: --dead-link-1" class="link-dead-note" data-pagefind-ignore="">As of November 17, 02026, this link has rotted.</span>'
  )
})

test('a dead link keeps its own classes', async () => {
  const html = await renderDead(
    '<a class="underline text-yellow-300" href="https://dead.example/">Gone</a>'
  )
  assert.match(html, /class="underline text-yellow-300 link-dead"/)
})

test('an href is matched the way links:check records it: &amp; decoded, trimmed', async () => {
  for (const href of [
    'https://dead.example/?a=1&amp;b=2',
    'https://dead.example/?a=1&b=2',
    'https://dead.example/ ',
    ' https://dead.example/',
  ]) {
    const html = await renderDead(`<a href="${href}">Gone</a>`)
    assert.match(html, /class="link-dead"/, href)
  }
})

test('each dead link on a page gets its own popover id and anchor', async () => {
  const html = await renderDead(
    '<a href="https://dead.example/">One</a> <a href="https://other.example/">Two</a>'
  )
  assert.match(html, /popovertarget="dead-link-1"/)
  assert.match(html, /id="dead-link-2"/)
  assert.match(html, /position-anchor: --dead-link-2/)
  assert.match(html, /As of January 01, 02027/)
})

test('popover ids include the page URL', async () => {
  const html = await renderDead(
    '<a href="https://dead.example/">Gone</a>',
    DEAD,
    { inputPath: 'music/index.html' }
  )
  assert.match(html, /id="dead-link-music-1"/)
})

test('live, relative, own and undated links are left alone', async () => {
  const links = [
    '<a href="https://alive.example/">Alive</a>',
    '<a href="/music/">Music</a>',
    '<a href="https://nor.the-rn.info/rm_ation/gone/">Own</a>',
    '<a href="https://bad-date.example/">Bad date</a>',
  ].join('')
  assert.equal(await renderDead(links), links)
})

test('without dead-links.json the plugin changes nothing', async () => {
  const html = '<a href="https://dead.example/">Gone</a>'
  assert.equal(await renderDead(html, null), html)
})
