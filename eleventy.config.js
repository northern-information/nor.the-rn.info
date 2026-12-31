import { EleventyHtmlBasePlugin, IdAttributePlugin } from '@11ty/eleventy'
import markdownIt from 'markdown-it'
import { DateTime } from 'luxon'
import { execFileSync } from 'child_process'
import implicitFigures from 'markdown-it-implicit-figures'
import discography from '@tyleretters/discography'
import projects from './src/data/projects.js'
import { existsSync, readFileSync } from 'fs'
import {
  IMAGE_MIME_TYPES,
  imagesPlugin,
  OPTIMIZED_DIR,
  OPTIMIZED_URL_PATH,
  R2,
  SOURCE_DIR,
  SOURCE_URL_PATH,
} from './lib/images.js'
import { sectionAnchorsPlugin } from './lib/sectionAnchors.js'
import { assetVersion } from './lib/assetVersion.js'
import { deadLinksPlugin } from './lib/deadLinks.js'
import { getReleasePost } from './lib/releasePosts.js'
import { getSameAs } from './lib/releaseLinks.js'
import {
  formatUTCFull,
  formatUTCISO,
  formatUTCYear,
  getReleaseTimestamp,
  getUTCYear,
  toLongNowYear,
} from './lib/dates.js'

const discographyPackageJson = JSON.parse(
  readFileSync(
    new URL(
      './node_modules/@tyleretters/discography/package.json',
      import.meta.url
    ),
    'utf8'
  )
)

const git = (...args) => {
  try {
    // Outside a repository git fails, and the fallback below is the answer:
    // keep its "not a git repository" message off the console.
    return execFileSync('git', args, {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim()
  } catch {
    return 'unknown'
  }
}

// HtmlBasePlugin adds this prefix to output URLs. The Worker strips it.
export const PATH_PREFIX = '/rm_ation/'

export const META = {
  APPLE_TOUCH_ICON: 'apple-touch-icon.png',
  AUTHOR: 'Tyler Etters',
  BUILD_TIME: new Date().toISOString(),
  CANONICAL: `https://nor.the-rn.info${PATH_PREFIX}`,
  CREATIVE_COMMONS: 'https://creativecommons.org/licenses/by/4.0/',
  DESCRIPTION: 'LONG LIVE THE LOST ONES',
  FAVICON: 'favicon.ico',
  FEED: 'feed.xml',
  GIT_HASH_SHORT: git('rev-parse', '--short', 'HEAD'),
  GIT_HASH: git('rev-parse', 'HEAD'),
  GITHUB_URL: 'https://github.com/northern-information/nor.the-rn.info',
  INVOCATION: 'cd LOST_DIR && ./DISAPPEAR',
  LOGO: 'applied-sciences-and-phantasms-working-division.png',
  PATH_PREFIX,
  THEME_COLOR: '#000000',
  DISCOGRAPHY_URL: 'https://www.npmjs.com/package/@tyleretters/discography',
  DISCOGRAPHY_VERSION: discographyPackageJson.version,
  TITLE: 'Northern Information',
  YEAR: toLongNowYear(new Date().getUTCFullYear()),
}

export const DIRS = {
  DATA: 'data',
  INCLUDES: 'includes',
  INPUT: 'src',
  LAYOUTS: 'layouts',
  OUTPUT: 'dist',
  POSTS: 'posts',
}

const getReleaseSlug = (release) =>
  `${release.project_slug}/${release.release_slug}/`

// Releases use alias slugs. Project pages exist only for the canonical slug.
const getProjectSlugs = (project) => project.slugs || [project.slug]

export const getCanonicalProjectSlug = (projectSlug) =>
  projects.find((project) => getProjectSlugs(project).includes(projectSlug))
    ?.slug ?? projectSlug

// Sorted, unprefixed page URLs for the XML and HTML sitemaps.
const collectSitemapUrls = (collection) => {
  const seen = new Set()
  for (const item of collection || []) {
    const url = item && item.url
    if (typeof url !== 'string' || !url.startsWith('/')) continue
    // Pages only: feeds, robots.txt and data files end in neither.
    if (!(url.endsWith('/') || url.endsWith('.html'))) continue
    seen.add(url)
  }
  return [...seen].sort((a, b) => a.localeCompare(b))
}

// A directory tree from flat pathnames. A name with a trailing slash has children.
const buildSitemapTree = (pathnames) => {
  const root = { segment: '/', url: null, isHtml: false, children: new Map() }

  for (const pathname of pathnames) {
    if (pathname === '/') {
      root.url = '/'
      continue
    }
    const isHtml = pathname.endsWith('.html')
    const segments = pathname.replace(/\/+$/, '').split('/').filter(Boolean)
    let node = root
    segments.forEach((segment, index) => {
      if (!node.children.has(segment)) {
        node.children.set(segment, {
          segment,
          url: null,
          isHtml: false,
          children: new Map(),
        })
      }
      node = node.children.get(segment)
      if (index === segments.length - 1) {
        node.url = pathname
        node.isHtml = isHtml
      }
    })
  }

  const finalize = (node) => {
    const children = [...node.children.values()]
      .map(finalize)
      .sort((a, b) => a.name.localeCompare(b.name))
    let name
    if (node.segment === '/') name = '/'
    else if (node.isHtml) name = node.segment
    else name = node.segment + (children.length ? '/' : '')
    return { name, url: node.url || null, children }
  }

  return finalize(root)
}

// "00:03:13" -> "PT0H3M13S" (ISO 8601 duration for schema.org).
const toIsoDuration = (length) => {
  const parts = String(length || '')
    .split(':')
    .map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return undefined
  const [h, m, s] = parts
  return `PT${h}H${m}M${s}S`
}

// JSON.stringify drops undefined, so an invalid date leaves the key out.
const toIsoDate = (date) => formatUTCISO(date) || undefined

// schema.org JSON-LD for release, project and post pages. Returns null for
// other pages. `url` and `image` are absolute.
const getStructuredData = ({
  release,
  project,
  isPost,
  title,
  date,
  url,
  image,
}) => {
  if (release) {
    return {
      '@context': 'https://schema.org',
      '@type': 'MusicAlbum',
      name: release.title,
      url,
      image,
      datePublished: toIsoDate(release.released),
      byArtist: { '@type': 'MusicGroup', name: release.project },
      sameAs: getSameAs(release, discography),
      numTracks: release.tracks?.length,
      track: release.tracks?.map((track) => ({
        '@type': 'MusicRecording',
        name: track.title,
        // Only compilations name an artist for each track.
        byArtist: track.artist
          ? { '@type': 'MusicGroup', name: track.artist }
          : undefined,
        duration: toIsoDuration(track.length),
      })),
    }
  }
  if (project) {
    return {
      '@context': 'https://schema.org',
      '@type': 'MusicGroup',
      name: project.name,
      url,
      image,
      description: project.bio,
      sameAs: project.website ? [project.website] : undefined,
    }
  }
  if (isPost) {
    return {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: title,
      url,
      image,
      datePublished: toIsoDate(date),
      author: { '@type': 'Person', name: META.AUTHOR },
    }
  }
  return null
}

export default async (eleventyConfig) => {
  // JSON for a <script> element: `<` is escaped so `</script>` cannot occur.
  eleventyConfig.addFilter('jsonLd', (data) =>
    data ? JSON.stringify(data).replace(/</g, '\\u003c') : ''
  )
  eleventyConfig.addFilter('structuredData', getStructuredData)

  eleventyConfig.addShortcode('getTitle', (title) => {
    return title && title !== META.TITLE
      ? `${title} | ${META.TITLE}`
      : META.TITLE
  })

  // `?ver=` for CSS and JS: a hash of the listed files (see lib/assetVersion.js).
  // Paths are from the project root. dist/styles/tailwind.css exists because
  // `npm run build` runs the Tailwind CLI first. The dev server starts both at
  // once, so a file can be missing there; the Worker is not in that path.
  eleventyConfig.addShortcode('assetVersion', (...files) => {
    try {
      return assetVersion(...files)
    } catch (error) {
      if (process.env.ELEVENTY_RUN_MODE === 'serve') return 'dev'
      throw error
    }
  })

  eleventyConfig.addFilter('padIndex', (index) => {
    return String(index).padStart(2, '0')
  })

  eleventyConfig.addFilter('formatTrackLength', (input) => {
    if (typeof input !== 'string') return input
    return input.replace(/^00:/, '')
  })

  // UTC date filters (see lib/dates.js).
  eleventyConfig.addFilter('dateToUTCFull', formatUTCFull)
  eleventyConfig.addFilter('dateToUTCYear', formatUTCYear)
  eleventyConfig.addFilter('dateToUTCISO', formatUTCISO)

  const markdownLib = markdownIt({
    html: true,
    breaks: true,
  }).use(implicitFigures, {
    figcaption: false,
  })

  // Remote images (release covers on R2) skip imagesPlugin.
  const defaultImageRender = markdownLib.renderer.rules.image
  markdownLib.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const src = token.attrGet('src') || ''
    if (/^https?:\/\//.test(src)) {
      token.attrSet('eleventy:ignore', '')
    }
    return defaultImageRender(tokens, idx, options, env, self)
  }

  eleventyConfig.setLibrary('md', markdownLib)

  eleventyConfig.addFilter('markdown', (content) => markdownLib.render(content))

  const linkifyUrl = (url) => {
    const trailingPunct = /[.,;:!?)]+$/
    const match = url.match(trailingPunct)
    const cleanUrl = match ? url.slice(0, -match[0].length) : url
    const trailing = match ? match[0] : ''
    return `<a href="${cleanUrl}" class="text-yellow-300 underline hover:text-yellow-500 hover:no-underline">${cleanUrl}</a>${trailing}`
  }

  eleventyConfig.addFilter('linkify', (content) => {
    if (typeof content !== 'string') return content
    // Link bare URLs. Tags and existing <a> elements land at odd indexes.
    const skipRegex = /(<a\b[\s\S]*?<\/a>|<[^>]*>)/gi
    const urlRegex = /https?:\/\/[^\s<>"']+/gi
    return content
      .split(skipRegex)
      .map((part, i) =>
        i % 2 === 1 ? part : part.replace(urlRegex, linkifyUrl)
      )
      .join('')
  })

  // Plain-text excerpt (tags stripped, common entities decoded). Escape it at
  // the point of use, e.g. `| escape` inside an HTML attribute.
  eleventyConfig.addFilter('extractExcerpt', (content, maxLength = 160) => {
    if (typeof content !== 'string') return ''
    const entities = {
      amp: '&',
      lt: '<',
      gt: '>',
      quot: '"',
      apos: "'",
      nbsp: ' ',
    }
    const text = content
      .replace(/<[^>]+>/g, '')
      .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (match, dec, hex, name) => {
        if (dec) return String.fromCodePoint(Number(dec))
        if (hex) return String.fromCodePoint(parseInt(hex, 16))
        return entities[name.toLowerCase()] ?? match
      })
      .replace(/\s+/g, ' ')
      .trim()
    if (text.length <= maxLength) return text
    return text.slice(0, maxLength).replace(/\s\S*$/, '') + '...'
  })

  eleventyConfig.addFilter('extractFirstImage', (content) => {
    if (typeof content !== 'string') return null
    const imgMatch = content.match(/<img[^>]+src=["']([^"']+)["']/i)
    return imgMatch ? imgMatch[1] : null
  })

  eleventyConfig.addFilter('toAbsoluteUrl', (url, baseUrl) => {
    if (!url || typeof url !== 'string') return url
    if (url.startsWith('http://') || url.startsWith('https://')) return url
    const base = baseUrl.replace(/\/$/, '')
    return url.startsWith('/') ? base + url : `${base}/${url}`
  })

  eleventyConfig.addFilter('imageMimeType', (url) => {
    const ext = String(url).split(/[?#]/)[0].split('.').pop().toLowerCase()
    return IMAGE_MIME_TYPES[ext] || 'application/octet-stream'
  })

  eleventyConfig.addFilter('dateToRfc822Utc', (dateObj) =>
    new Date(dateObj).toUTCString()
  )

  // security.txt `Expires`: RFC 9116 asks for less than a year.
  eleventyConfig.addFilter('securityTxtExpires', (date) =>
    DateTime.fromISO(date, { zone: 'utc' })
      .plus({ days: 364 })
      .startOf('second')
      .toISO({ suppressMilliseconds: true })
  )

  // Feed content has not been through HtmlBasePlugin, so root-relative URLs
  // are unprefixed and resolve against META.CANONICAL. Relative URLs resolve
  // against `pageUrl`. Schemes, `//` and `#` URLs pass through.
  eleventyConfig.addFilter(
    'convertHtmlToAbsoluteUrls',
    (htmlContent, pageUrl) => {
      if (typeof htmlContent !== 'string') return htmlContent

      const toAbsolute = (url) => {
        if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return url
        if (url.startsWith('/')) {
          return new URL(url.slice(1), META.CANONICAL).toString()
        }
        return new URL(url, pageUrl).toString()
      }

      return htmlContent
        .replace(
          /(?<![\w-])(src|href)=(["'])(.*?)\2/gi,
          (_, attr, quote, url) =>
            `${attr}=${quote}${toAbsolute(url.trim())}${quote}`
        )
        .replace(/(?<![\w-])srcset=(["'])(.*?)\1/gi, (_, quote, srcset) => {
          const candidates = srcset.split(',').map((candidate) => {
            const [url, ...descriptor] = candidate.trim().split(/\s+/)
            return [toAbsolute(url), ...descriptor].join(' ')
          })
          return `srcset=${quote}${candidates.join(', ')}${quote}`
        })
    }
  )

  // Nunjucks `replace` counts matches from the start. It has no replace_last.
  eleventyConfig.addFilter('replaceLast', (s, find, replace) => {
    if (typeof s !== 'string') return s
    const i = s.lastIndexOf(find)
    return i === -1 ? s : s.slice(0, i) + replace + s.slice(i + find.length)
  })

  // `base` is META.CANONICAL, with the prefix and trailing slash.
  eleventyConfig.addFilter('sitemapUrls', (collection, base) =>
    collectSitemapUrls(collection).map((url) =>
      new URL(url.slice(1), base).toString()
    )
  )

  eleventyConfig.addFilter('sitemapTree', (collection) =>
    buildSitemapTree(collectSitemapUrls(collection))
  )

  // All inputs are trusted. Escape attribute values with `| escape`.
  eleventyConfig.setNunjucksEnvironmentOptions({
    autoescape: false,
  })

  eleventyConfig.addPlugin(IdAttributePlugin)
  eleventyConfig.addPlugin(sectionAnchorsPlugin)
  eleventyConfig.addPlugin(deadLinksPlugin, {
    rootDir: new URL('.', import.meta.url).pathname,
  })

  eleventyConfig.addPlugin(EleventyHtmlBasePlugin)

  // A production build reads only images.manifest.json (see lib/images.js).
  const isServe = process.env.ELEVENTY_RUN_MODE === 'serve'
  eleventyConfig.addPlugin(imagesPlugin, {
    process: isServe || process.env.IMAGES_PROCESS === '1',
  })

  if (isServe) {
    // Serve local images in place (never copied to dist/). Redirect missing
    // ones to R2.
    eleventyConfig.setServerPassthroughCopyBehavior('passthrough')
    eleventyConfig.addPassthroughCopy({ [SOURCE_DIR]: SOURCE_URL_PATH })
    eleventyConfig.addPassthroughCopy({ [OPTIMIZED_DIR]: OPTIMIZED_URL_PATH })
    const localDirs = {
      [SOURCE_URL_PATH]: SOURCE_DIR,
      [OPTIMIZED_URL_PATH]: OPTIMIZED_DIR,
    }
    eleventyConfig.setServerOptions({
      middleware: [
        (req, res, next) => {
          const pathname = req.url.split(/[?#]/)[0]
          const unprefixed = pathname.startsWith(PATH_PREFIX)
            ? pathname.slice(PATH_PREFIX.length - 1)
            : pathname
          const urlPath = Object.keys(localDirs).find((dir) =>
            unprefixed.startsWith(dir)
          )
          if (!urlPath) return next()
          const name = unprefixed.slice(urlPath.length)
          let file
          try {
            file = `${localDirs[urlPath]}/${decodeURIComponent(name)}`
          } catch {
            return next()
          }
          if (existsSync(file)) return next()
          res.writeHead(302, {
            Location: `${R2.PUBLIC_URL}${urlPath}${name}`,
          })
          res.end()
        },
      ],
    })
  }

  eleventyConfig.addPassthroughCopy(`${DIRS.INPUT}/${META.APPLE_TOUCH_ICON}`)
  eleventyConfig.addPassthroughCopy(`${DIRS.INPUT}/${META.FAVICON}`)
  eleventyConfig.addPassthroughCopy(`${DIRS.INPUT}/${META.LOGO}`)
  eleventyConfig.addPassthroughCopy(`${DIRS.INPUT}/styles/pagefind.css`)
  eleventyConfig.addPassthroughCopy(`${DIRS.INPUT}/scripts`)
  eleventyConfig.addPassthroughCopy({
    'node_modules/webamp/built/webamp.bundle.min.mjs':
      'scripts/vendor/webamp.mjs',
  })
  eleventyConfig.addPassthroughCopy(`${DIRS.INPUT}/fonts`)

  eleventyConfig.addCollection('discography', () => {
    return discography.map((release) => ({
      ...release,
      slug: getReleaseSlug(release),
      canonical_project_slug: getCanonicalProjectSlug(release.project_slug),
    }))
  })

  // Each release's music videos, newest release first.
  eleventyConfig.addCollection('releaseVideos', () =>
    discography
      .toSorted(
        (a, b) =>
          getReleaseTimestamp(b.released) - getReleaseTimestamp(a.released)
      )
      .flatMap(({ project, released, videos = [] }) =>
        videos.map((video) => ({ ...video, project, released }))
      )
  )

  eleventyConfig.addCollection('projects', () => {
    const discographyProjectSlugs = [
      ...new Set(discography.map((r) => r.project_slug)),
    ]
    const allProjectSlugs = new Set(projects.flatMap(getProjectSlugs))
    const missing = discographyProjectSlugs.filter(
      (slug) => !allProjectSlugs.has(slug)
    )
    // Release pages link to /project/<slug>/, which exists only for the
    // projects in projects.js.
    if (missing.length > 0) {
      throw new Error(
        `Discography projects missing from src/data/projects.js: ${missing.join(', ')}`
      )
    }

    return projects.map((project) => {
      const matchSlugs = getProjectSlugs(project)
      const releases = discography
        .filter((r) => matchSlugs.includes(r.project_slug))
        .map((r) => ({ ...r, slug: getReleaseSlug(r) }))
        .sort(
          (a, b) =>
            getReleaseTimestamp(b.released) - getReleaseTimestamp(a.released)
        )

      const years = releases
        .map((r) => getUTCYear(r.released))
        .filter((y) => y !== null)
        .sort((a, b) => a - b)

      const earliestYear = years.length > 0 ? toLongNowYear(years[0]) : null
      const latestYear = years.length > 0 ? toLongNowYear(years.at(-1)) : null

      return {
        ...project,
        releases,
        earliestYear,
        latestYear,
        dateRange: earliestYear
          ? project.active
            ? `${earliestYear} — Present`
            : earliestYear === latestYear
              ? earliestYear
              : `${earliestYear} — ${latestYear}`
          : '',
      }
    })
  })

  for (const release of discography) {
    const { file, content, data } = getReleasePost(
      release,
      getCanonicalProjectSlug(release.project_slug)
    )
    eleventyConfig.addTemplate(`${DIRS.POSTS}/${file}`, content, data)
  }

  const getPosts = (collectionApi) =>
    collectionApi.getFilteredByGlob(`${DIRS.INPUT}/${DIRS.POSTS}/*`)

  eleventyConfig.addCollection('posts', getPosts)

  eleventyConfig.addCollection('postsByYear', (collectionApi) => {
    const grouped = Object.groupBy(getPosts(collectionApi), (post) =>
      toLongNowYear(post.date.getUTCFullYear())
    )

    return Object.entries(grouped)
      .map(([year, posts]) => ({
        year,
        posts: posts.sort((a, b) => b.date - a.date),
      }))
      .sort((a, b) => b.year.localeCompare(a.year))
  })

  return {
    pathPrefix: PATH_PREFIX,
    markdownTemplateEngine: 'njk',
    dir: {
      input: DIRS.INPUT,
      data: DIRS.DATA,
      includes: DIRS.INCLUDES,
      layouts: DIRS.LAYOUTS,
      output: DIRS.OUTPUT,
    },
  }
}
