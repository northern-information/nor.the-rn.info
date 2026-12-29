import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import discography from '@tyleretters/discography'
import projectsData from '../src/data/projects.js'
import configure from '../eleventy.config.js'

// Run the real config against a stub that records each collection. Every
// other config call is a no-op (same approach as filters.test.js).
const collections = {}
const stubConfig = new Proxy(
  {},
  {
    get: (_, key) =>
      key === 'addCollection'
        ? (name, fn) => {
            collections[name] = fn
          }
        : () => {},
  }
)
await configure(stubConfig)

// Worked out here without the config's parseDate: "02025-11-18", partial
// "02008-??-??" (sorts as January 1st) or a Date.
const releaseYear = (released) =>
  released instanceof Date
    ? released.getUTCFullYear()
    : Number(
        String(released)
          .replace(/^0(\d{4})/, '$1')
          .slice(0, 4)
      )

const releaseTime = (released) => {
  if (released instanceof Date) return released.getTime()
  const [y, m, d] = String(released)
    .replace(/^0(\d{4})/, '$1')
    .split('-')
    .map((part) => (part.includes('?') ? '01' : part))
  return Date.UTC(Number(y), Number(m) - 1, Number(d))
}

const longNow = (year) => String(year).padStart(5, '0')

test('discography: every release, with its slug and canonical project slug', () => {
  const releases = collections.discography()
  assert.equal(releases.length, discography.length)
  for (const release of releases) {
    assert.equal(
      release.slug,
      `${release.project_slug}/${release.release_slug}/`
    )
    const owner = projectsData.find((project) =>
      (project.slugs || [project.slug]).includes(release.project_slug)
    )
    assert.equal(
      release.canonical_project_slug,
      owner ? owner.slug : release.project_slug,
      release.slug
    )
  }
})

test('discography: an alias project slug maps to its canonical project', () => {
  const aliased = collections
    .discography()
    .filter(
      (release) => release.canonical_project_slug !== release.project_slug
    )
  assert.ok(aliased.length > 0, 'the data has no aliased releases to check')
  for (const release of aliased) {
    const project = projectsData.find(
      (p) => p.slug === release.canonical_project_slug
    )
    assert.ok(project.slugs.includes(release.project_slug), release.slug)
  }
})

test('projects: every project in discography is in projects.js', () => {
  // A missing project throws: its releases would have no project page.
  assert.doesNotThrow(
    () => collections.projects(),
    'add the missing projects to src/data/projects.js'
  )
})

test('projects: a missing project fails the build and names the slug', () => {
  discography.push({ project_slug: 'not-a-project', released: '02020-01-01' })
  try {
    assert.throws(() => collections.projects(), /not-a-project/)
  } finally {
    discography.pop()
  }
})

test('projects: each project gets its own releases, newest first, with slugs', () => {
  const projects = collections.projects()
  assert.equal(projects.length, projectsData.length)
  for (const project of projects) {
    const slugs = project.slugs || [project.slug]
    const expected = discography.filter((r) => slugs.includes(r.project_slug))
    assert.equal(project.releases.length, expected.length, project.slug)
    for (const release of project.releases) {
      assert.ok(slugs.includes(release.project_slug), project.slug)
      assert.equal(
        release.slug,
        `${release.project_slug}/${release.release_slug}/`
      )
    }
    const times = project.releases.map((r) => releaseTime(r.released))
    for (let i = 1; i < times.length; i++) {
      assert.ok(times[i - 1] >= times[i], `${project.slug} is out of order`)
    }
  }
})

test('projects: a multi-slug project collects the releases of every slug', () => {
  const project = collections.projects().find((p) => p.slugs)
  assert.ok(project, 'the data has no multi-slug project to check')
  const releaseSlugs = new Set(project.releases.map((r) => r.project_slug))
  assert.deepEqual([...releaseSlugs].sort(), [...project.slugs].sort())
})

test('projects: earliest and latest years in Long Now format, partial dates included', () => {
  for (const project of collections.projects()) {
    if (!project.releases.length) {
      assert.equal(project.earliestYear, null, project.slug)
      assert.equal(project.latestYear, null, project.slug)
      continue
    }
    const years = project.releases.map((r) => releaseYear(r.released))
    assert.equal(
      project.earliestYear,
      longNow(Math.min(...years)),
      project.slug
    )
    assert.equal(project.latestYear, longNow(Math.max(...years)), project.slug)
  }
})

test('projects: dateRange is "— Present", one year, a range or empty', () => {
  const kinds = new Set()
  for (const project of collections.projects()) {
    const { earliestYear, latestYear, dateRange } = project
    let expected
    if (!earliestYear) expected = ''
    else if (project.active) expected = `${earliestYear} — Present`
    else if (earliestYear === latestYear) expected = earliestYear
    else expected = `${earliestYear} — ${latestYear}`
    assert.equal(dateRange, expected, project.slug)
    kinds.add(
      !earliestYear
        ? 'empty'
        : project.active
          ? 'active'
          : earliestYear === latestYear
            ? 'single'
            : 'range'
    )
  }
  // Every non-empty kind is in the data today. Keep it that way, or this
  // test no longer covers a branch.
  for (const kind of ['active', 'single', 'range']) {
    assert.ok(kinds.has(kind), `no ${kind} project in the data`)
  }
})

test('projects: a project with no releases has no years and an empty dateRange', () => {
  projectsData.push({ slug: 'no-releases', name: 'No Releases', active: true })
  try {
    const project = collections.projects().find((p) => p.slug === 'no-releases')
    assert.deepEqual(project.releases, [])
    assert.equal(project.earliestYear, null)
    assert.equal(project.latestYear, null)
    assert.equal(project.dateRange, '')
  } finally {
    projectsData.pop()
  }
})

test('projects: a release with an unparseable date sorts last and adds no year', () => {
  const real = collections.projects().find((p) => p.slug === 'stuxnet')
  discography.push({
    project_slug: 'stuxnet',
    release_slug: 'undated',
    released: 'someday',
  })
  try {
    const project = collections.projects().find((p) => p.slug === 'stuxnet')
    assert.equal(project.releases.at(-1).release_slug, 'undated')
    assert.equal(project.earliestYear, real.earliestYear)
    assert.equal(project.latestYear, real.latestYear)
  } finally {
    discography.pop()
  }
})

// Stand-ins for Eleventy's collection API and its post objects.
const post = (iso) => ({ date: new Date(iso), iso })
const collectionApi = (posts) => {
  const globs = []
  return {
    globs,
    getFilteredByGlob: (glob) => {
      globs.push(glob)
      return [...posts]
    },
  }
}

test('posts: every file in src/posts/', () => {
  const posts = [post('2025-01-01T00:00:00Z')]
  const api = collectionApi(posts)
  assert.deepEqual(collections.posts(api), posts)
  assert.deepEqual(api.globs, ['src/posts/*'])
})

test('postsByYear: Long Now years, newest year first, newest post first', () => {
  const api = collectionApi([
    post('2024-03-01T00:00:00Z'),
    post('2025-06-01T00:00:00Z'),
    post('2025-02-01T00:00:00Z'),
    post('2025-11-01T00:00:00Z'),
  ])
  const grouped = collections.postsByYear(api)
  assert.deepEqual(api.globs, ['src/posts/*'])
  assert.deepEqual(
    grouped.map(({ year, posts }) => [year, posts.map((p) => p.iso)]),
    [
      [
        '02025',
        [
          '2025-11-01T00:00:00Z',
          '2025-06-01T00:00:00Z',
          '2025-02-01T00:00:00Z',
        ],
      ],
      ['02024', ['2024-03-01T00:00:00Z']],
    ]
  )
})

test('postsByYear: a post dated January 1st stays in its UTC year', () => {
  // Midnight UTC on January 1st is still December 31st in the test's
  // America/Los_Angeles time zone.
  const grouped = collections.postsByYear(
    collectionApi([post('2026-01-01T00:00:00Z'), post('2025-12-31T00:00:00Z')])
  )
  assert.deepEqual(
    grouped.map(({ year, posts }) => [year, posts.map((p) => p.iso)]),
    [
      ['02026', ['2026-01-01T00:00:00Z']],
      ['02025', ['2025-12-31T00:00:00Z']],
    ]
  )
})

test('releaseVideos: every discography video once, newest release first', () => {
  const videos = collections.releaseVideos()
  const expected = discography.flatMap((release) => release.videos ?? [])
  assert.ok(expected.length > 0)
  assert.deepEqual(
    videos.map((video) => video.youtube_id).sort(),
    expected.map((video) => video.youtube_id).sort()
  )
  assert.ok(videos.every((video) => video.project && video.released))
  const times = videos.map((video) => releaseTime(video.released))
  assert.deepEqual(
    times,
    times.toSorted((a, b) => b - a)
  )
})

test('video.md lists only videos that are not in the discography', () => {
  const page = readFileSync(
    new URL('../src/pages/video.md', import.meta.url),
    'utf8'
  )
  const ids = [...page.matchAll(/^ {2}- id: (\S+)$/gm)].map(([, id]) => id)
  assert.ok(ids.length > 0)
  const releaseIds = collections
    .releaseVideos()
    .map((video) => video.youtube_id)
  assert.deepEqual(
    ids.filter((id) => releaseIds.includes(id)),
    []
  )
})
