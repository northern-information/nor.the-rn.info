# CLAUDE.md

This file provides guidance to Claude Code when working with this repository.

## Project Overview

**Nunjucks autoescape is disabled** (`setNunjucksEnvironmentOptions({ autoescape: false })` in `eleventy.config.js`). All template inputs come from trusted sources (markdown content, JS data files in `src/data/`, package constants). Even trusted text can contain `"` or `&`, so pipe interpolations through `| escape` wherever they land in an HTML attribute (`alt`, `content`, `data-*`) or an XML text node (`feed.xml`). `extractExcerpt` returns plain text for exactly this reason — escape it at the point of use. If you ever introduce user-supplied input into a template, escape it explicitly with the `| escape` filter. `test/templates.test.js` fails on an unescaped interpolation in a text attribute (`alt`, `title`, `content`, `aria-label`, `placeholder`, `data-*`). Use single quotes for strings inside such an interpolation (`{{ (ogType or 'website') | escape }}`), so the test can read the attribute.

**The site is served from the `/rm_ation/` path prefix.** `PATH_PREFIX` in `eleventy.config.js` is returned as Eleventy's `pathPrefix`, and `EleventyHtmlBasePlugin` rewrites every root-relative `href`/`src`/`srcset` in the HTML output to include it. `dist/` itself stays flat. In production the Cloudflare Worker at `worker/index.js` strips the prefix before forwarding to the `ASSETS` binding. The Eleventy dev server honors `pathPrefix` natively (it redirects `/` to `/rm_ation/`).

Rules that follow from this:

- Write internal links and image paths root-relative and **unprefixed** (`/music/`, `/images/foo.jpg`). A hard-coded `/rm_ation/...` would be prefixed a second time (`/rm_ation/rm_ation/...`).
- Absolute URLs (canonical, `og:*`, sitemap, feeds) are built from `META.CANONICAL` (`https://nor.the-rn.info/rm_ation/`), never the bare domain — the Worker 301-redirects unprefixed paths.
- CSS built by the Tailwind CLI is not processed by the base plugin, so `url()` references in `src/styles/tailwind.css` are relative (`../fonts/...`).

## Node version

The Node version is pinned in three places that must stay in sync:

- `.node-version` — read by nodenv
- `.nvmrc` — read by nvm and by CI (`actions/setup-node` `node-version-file`)
- `package.json` `engines.node`

Use the exact patch version (e.g. `26.13.1`), never a range or major-only (`^26`, `26`). When bumping Node, update all three files in the same commit and regenerate `package-lock.json`.

npm 11.19+ (bundled with Node 24.21 and later) blocks dependency install scripts unless they're listed in `allowScripts`. `esbuild`, `workerd`, `@parcel/watcher` and `fsevents` are explicitly denied (`false`) in `package.json` so `npm ci` doesn't warn about them: they fall back to their prebuilt binaries, and `npm run build`, `wrangler dev` and `wrangler deploy` all work without them. A new dependency with an install script will warn again; review it, then run `npm install-scripts deny <pkg>` or `npm install-scripts approve <pkg>`. `approve` won't override an existing `false` entry, so to allow one of the four, change its value to `true` by hand.

## Dependencies

- `package.json` pins exact versions. Add one with `npm install --save-dev --save-exact <pkg>@<version>`.
- Never delete `package-lock.json`. Regenerating it moves every transitive dependency at once. `npm run clean` keeps it.
- Dependabot (`.github/dependabot.yml`) opens a weekly grouped PR for npm and for GitHub Actions, one week after a release (`cooldown`). `@tyleretters/discography` gets its own PR with no cooldown, because a bump publishes new releases and their posts.
- Actions are pinned to a commit SHA with the version in a comment. Dependabot updates both.
- When you bump Wrangler, also move `compatibility_date` in `wrangler.jsonc` forward. Read the [compatibility flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/) that turn on between the old and new date, then check the routes with `npm run worker:dev` before you merge.
- `overrides` pins `katex` to 0.19.4. markdownlint pulls in a vulnerable KaTeX through `micromark-extension-math` but never renders math with it. Drop the override once `micromark-extension-math` depends on a fixed KaTeX. Do not `npm audit fix --force`: it downgrades markdownlint-cli2.

## Testing

- `npm test` — unit tests in `test/` (Node's built-in test runner, no framework). The script sets `TZ=America/Los_Angeles` so a filter that formats in local time fails. A new filter, collection, helper in `lib/`, or Worker route needs a test. Follow the existing stubs:
  - `test/filters.test.js` runs the real `eleventy.config.js` against a stub config that records filters and collections.
  - `test/sectionAnchors.test.js` and `test/deadLinks.test.js` build one page through Eleventy with only the plugin under test (`test/helpers/render.js`).
  - `test/worker.test.js` calls the Worker with stub `ASSETS` and `IMAGES` bindings and a `caches.default` backed by a `Map`.
  - Repository rules are tests too: `test/posts.test.js` (file names, dates, quoted titles), `test/templates.test.js` (`| escape` in text attributes) and `test/typography.test.js` (no curly quotes or ellipsis characters in `src/`, typed or as entities such as `&rsquo;`).
- `npm run lint` — ESLint (`eslint.config.js`: Node globals, browser globals for `src/scripts/`, Service Worker globals for `worker/`) and markdownlint (`.markdownlint.jsonc`). Fix the code rather than disabling a rule. For quoted text that must keep its words, wrap it in `<!-- markdownlint-disable RULE -->` and `<!-- markdownlint-enable RULE -->`, because Prettier puts a blank line after a `disable-next-line` comment and breaks it.
- `npm run pretty:check` — Prettier. `npm run pretty` fixes it. Review its changes to Markdown: it reflows lists and blockquotes, and malformed list markup can change meaning.
- `npm run check:dist` — run after `npm run build`. `scripts/check-dist.js` fails on asset URLs that do not resolve in `dist/`, image URLs that are not in `images.manifest.json`, `src`, `href` or `srcset` values that point into `src/`, a doubled `/rm_ation/` prefix, a page without exactly one `<h1>`, and pages built from `CLAUDE.md` or `AGENTS.md`.
- `npm run links:check` — run by hand after `npm run build`, every few months. `scripts/check-links.js` checks every `<a href>` in `dist/`. Broken internal links and our own external links (`isOwnUrl` in `lib/deadLinks.js`: the-rn.info hosts, our GitHub accounts and Pages) are errors: fix them in the source. Other external links that fail twice go into `dead-links.json` with the date first found. Commit that file. `lib/deadLinks.js` reads it at build time and marks each link red with a ☠ popover. 400/401/403/429, response timeouts and a 200 from Twitter (it sends one for missing profiles) are "unknown": they never mark a link, or unmark one. A host that never accepts a connection (`UND_ERR_CONNECT_TIMEOUT`, `EHOSTUNREACH`, `ENETUNREACH`) counts as dead. Not part of CI: it makes about 1,800 requests.
- `npm run check:repo` — `scripts/check-repo.js` fails on tracked files under `src/images/` or `src/img-optimized/`, image files other than the favicon, touch icon and logo, and any tracked file over 1 MB.
- `.github/workflows/check.yml` runs on every PR: `npm audit signatures`, `check:repo`, `lint`, `pretty:check`, `test`, `build` and `check:dist`. `deploy.yml` calls it as a reusable workflow, then builds and runs `wrangler deploy`.
- `dist/` is not cleaned between builds. Delete it before `check:dist` locally, or stale pages can fail the check.

## Key Patterns

### Date Handling

Dates in frontmatter (e.g., `date: 2025-12-24`) are parsed as midnight UTC. To display dates correctly regardless of local timezone, use the UTC date filters (`dateToUTCYear`, `dateToUTCFull`, `dateToUTCISO`) in templates and the helpers in `lib/dates.js` in JavaScript.

All of them go through `parseDate` in `lib/dates.js`, which accepts JS `Date` objects, ISO strings, 5-digit Long Now years (`02025-11-18`) and partial dates (`02006-??-??`). Reuse it (or `getReleaseTimestamp` for sorting, `getUTCYear` for a year) rather than re-parsing dates by hand.

Do not format a post date with `getFullYear()`, `toLocaleDateString()` or a date filter from a Nunjucks plugin: they use the local timezone and show the wrong day near a year boundary. Use `getUTCFullYear()` or `lib/dates.js` in JavaScript and the UTC filters in templates.

### Long Now Year Formatting

Years are displayed in 5-digit Long Now format (e.g., `02025`). `LONG_NOW_YEAR_DIGITS` in `lib/dates.js` controls the padding. Use `toLongNowYear(year)` from there.

### Directory Data Files

Use `.11tydata.js` files (not `.json`) for Eleventy directory data. JS files support computed data, static values, and helper functions in one place — no need to split across two files.

### Blog Posts

Posts are Markdown files in `src/posts/` named `YYYY-MM-DD-slug.md`, with `title` and `date` frontmatter. The file name date must equal `date`: the permalink comes from `date`, and `test/posts.test.js` fails when they differ. `layout` is set by `src/posts/posts.11tydata.js` — do not add it to individual posts.

The post layout renders the title as the page's `<h1>`, so headings in a post start at `##`. Use a heading, not a bold line, for a section title: headings get `§` anchors and screen readers can jump between them.

Every `.md` file in `src/posts/` is published as a post, so keep non-post Markdown (including agent instructions) out of that directory.

#### Title casing and quoting

These conventions apply to post titles (`title:` frontmatter) and Markdown headings.

Names of works and people are styled the way their creator styled them, and Chicago style doesn't override that. This covers release titles, track titles, titles of books, films, games and artworks, and artist and project names. Release posts take their titles and text from `@tyleretters/discography` (see Release Posts), so fix a wrong one there.

Don't restyle passages copied from elsewhere, such as the norns.community README in `2023-05-27-rebuilding-norns-community.md`, including their headings.

**Casing — Chicago-style Title Case:**

- Capitalize the first and last word always, plus all nouns, verbs (including `is`, `was`, `be`), adjectives, adverbs (including `so`), pronouns (including `it`, `its`, `that`), and subordinating conjunctions (`as`, `than`, `that`, `because`).
- Lowercase only when _not_ the first or last word: articles (`a`, `an`, `the`), coordinating conjunctions (`and`, `but`, `or`, `nor`, `for`, `so`/`yet` _as conjunctions_), and prepositions regardless of length (`of`, `to`, `in`, `from`, `with`, `upon`, `into`, etc.).
- Capitalize the first word of a subtitle after a colon (`P(l)ay: The Merry...`).

**Preserve, don't normalize:**

- Titles of works and names of artists and projects, as their creator styled them (`Ancient Sanctuary - Megabot#33`, `STUXNET`, `Magic: The Gathering Arena`).
- Intentionally stylized titles — all-caps (`DISSOLUTION`), all-lowercase (`midwest sad, part 1`), mixed/Unicode (`eXistenZ`, fancy script). Leave casing untouched. Known intentional examples: `Everything is everywhere now`, `That was closer to then` (lowercase mid-phrase), `arcologies Covered by CDM` (lowercase `arcologies`), and `norns community` (always lowercase, e.g. `Building "norns community"`).
- Proper nouns, acronyms, and product/domain names (`COVID-19`, `CDM`, `pi-hole.net`). Preserve original casing.
- The title of a referenced work that the author lowercases deliberately (`waking by Matt Lowery`).

**Quoting:**

- Always quote titles. Use double quotes: `title: "Post Title"`.
- If the title contains a literal `"`, use single quotes instead so the inner quotes don't need escaping: `title: 'Building "norns community"'`.

#### Straight quotes and ellipses

Use straight quotes (`"` and `'`) in all prose, titles, and data, never curly quotes (`“ ” ‘ ’`). Write an ellipsis as three periods (`...`), never the ellipsis character (U+2026). This includes text pasted from elsewhere: straighten the quotes and apostrophes and expand the ellipses in quoted passages and copied link text. markdown-it's `typographer` option is off, so the site renders them exactly as typed. `test/typography.test.js` fails on any of these characters in `src/`.

#### Dashes

These rules follow Chicago style and apply to prose posts. Don't change dashes in titles of works or in passages quoted from someone else.

- Use a closed em dash (`—`, no spaces) for a break in a sentence: `Recorded bells from Big Ben—currently under renovation—pealed in the new era.` Never a hyphen with a space on each side, and never a double hyphen (`--`).
- Drop a comma that would sit before an em dash.
- Use an en dash (`–`, no spaces) for ranges of numbers, years and times: `1962–2021`, `17:00–19:00 PDT`.
- Keep hyphens for compound words (`self-actualization`).
- An attribution after a quotation starts with an em dash: `—Roger Waters`.

#### Titles of works

These rules apply to prose posts and follow Chicago style. Don't change titles inside passages quoted from someone else.

- Italicize titles of long or standalone works: books, magazines and newspapers, films, TV series, albums, video games, plays, long poems, and paintings or other artworks. Use underscores: `_Zero Parades_`, `_Capitalist Realism_`.
- Put titles of shorter works and parts of a larger work in double quotes: songs and tracks, articles and blog posts, book chapters, TV episodes, short stories, and short poems.
- Put the italics inside a link: `[_Zero Parades_](https://...)`.
- In a caption that is otherwise italic, set the title in roman (reverse italics): `Dawn _by Tyler Etters, watercolor, 2020_`.
- Italics in Markdown titles aren't rendered, so write the title without underscores in `title:` frontmatter.

### Meta Tags and Social Sharing

Meta tags are rendered via `src/includes/metaTags.njk`:

- Blog posts get dynamic descriptions from `page.rawInput | markdown | extractExcerpt` — the post body itself, not `content`, which by the time `base.njk` renders is already wrapped in `post.njk`'s date/Edit/title chrome. Other pages fall back to `site.META.DESCRIPTION`
- When adding new page types, set `ogType` in the data cascade (posts get `article` from `src/posts/posts.11tydata.js`). `base.njk` includes `metaTags.njk`, which reads it from the page data and defaults to `website`

### Image Handling

Site images live in R2 (`intertext` bucket, `site/` prefix), not git. `src/images/` and `src/img-optimized/` are gitignored local copies. `lib/images.js` replaces `eleventyImageTransformPlugin`: it renders `<picture>` markup from the committed `images.manifest.json` with eleventy-img's own `generateObject`.

- Add an image: put it in `src/images/`, reference it as `/images/<name>`, run `npm run images`, commit `images.manifest.json` with the page. `npm run images` needs `wrangler login`.
- Never commit image files, not even with `git add -f`. `check:repo` fails the PR. History was rewritten on 02026-11-03 to remove them (first new commit `204c0d0`). Re-clone any clone from before that date instead of pushing from it.
- Upload before merge. The deploy does not upload, and a page whose image is not in the manifest fails the build.
- `npm run images:download` fills `src/images/` and `src/img-optimized/` from the public R2 domain. Run it on a fresh clone before `npm run images`, or `npm run images` regenerates every derivative.
- `npm run dev` processes local files it finds and redirects missing ones to `https://assets.the-rn.info/site/`. A production build never reads `src/images/`.
- `npm run worker:dev` uses an empty local R2, so every image is a 404. Run `node scripts/upload-images.js --local` first.
- Keep `IMAGE_OPTIONS` in `lib/images.js` equal for every run. Changing widths or formats needs a new `npm run images` with all originals present.
- GIF sources get `sharpOptions: { animated: true }` from `getSourceOptions` in `lib/images.js`. Without it eleventy-img keeps only the first frame. Animated GIFs output WebP and GIF only (no AVIF). Don't move the option into `IMAGE_OPTIONS`: it is part of the derivative hash, so every image would be renamed. Animated WebP sources are not supported: with the option on, eleventy-img drops AVIF and JPEG output for static WebPs too.
- Remote URLs get `eleventy:ignore` from the markdown-it image renderer (and directly in `release.njk` / `releaseCard.njk`). Any other `<img>` not under `/images/` fails the build. SVGs under `/images/` (the footer logo in `footer.njk`, the webring icon in `links.njk`) also carry `eleventy:ignore`, so they are served as-is from R2 with no derivatives.
- An `<img>` that overrides `loading` (e.g. `loading="eager"`) MUST also set `sizes` (e.g. `sizes="100vw"`). Without it the build fails with "Missing `sizes` attribute".

### Section anchors

`lib/sectionAnchors.js` adds a `§` self-link to each heading inside an element with `data-section-anchors` (the value lists the tags, for example `"h2,h3"` on the post `<article>`, `"h3"` on the release details). It reads the `id` that `IdAttributePlugin` assigns, so it must run after that plugin. CSS draws the `§` with `::before`, so search, feeds and excerpts do not contain it.

### Search

`src/layouts/search.njk` uses the Pagefind Component UI (`<pagefind-input>`, `<pagefind-summary>`, `<pagefind-results>`). `<pagefind-config>` sets `bundle-path` and `base-url` from `site.META.PATH_PREFIX`, because the base plugin does not rewrite those attributes.

`src/styles/pagefind.css` themes the built-in parts (input, summary) with `--pf-*` custom properties. The components reset inherited styles with `all: initial` and raise their own selector specificity, so rules on the inner `.pf-*` classes lose, and margins on the component elements are reset (space them with wrapper elements).

Pagefind indexes only `<main data-pagefind-body>` (`base.njk`) and drops pages without it. Set `searchIndex: false` in frontmatter for pages that only list other pages (blog, sitemap) or must not be found (404, search). Inside `<main>`, put `data-pagefind-ignore` on repeated chrome, such as the post date, the Edit link and the related-posts `<aside>`.

Result markup comes from the `<script type="text/pagefind-template">` blocks in `search.njk`, which use Tailwind classes. Keep them inside `{% raw %}`, because Pagefind's template syntax also uses `{{ }}`. Template markup inherits the `all: initial` values, so set font and color classes on it. Each result link must be an `<a>`, because arrow-key navigation moves between `<a>` elements.

### Chronofile

`/chronofile/` lists every project, playlist and download under the year it began. `lib/chronofile.js` merges `endeavors.js`, `playlists.js` and `resources.js` from `src/data/`. An endeavor's year is the start of its `dates`. A playlist's year is the one its title ends with, or its `year`. A resource needs `year`. Use the year an undated item was first committed. `test/chronofile.test.js` fails on an entry without a year or a type.

### Radio

`src/includes/radioBar.njk` puts two channels beside the title on every page (under it on phones): 1 is the mixes, 2 is every other release with MP3s. There is no stream. `lib/radio.js` lays the MP3s end to end in a loop (`/radio.json`), and `src/scripts/radio.js` works out from the UTC clock which file is on air and at what second, so every visitor hears the same moment. `/radio/` shows the next 24 hours in the visitor's local time.

- Track `length` in the discography is the schedule. A wrong length cuts a track off early or leaves a gap, so fix it in the discography.
- A new release goes to a fixed but random-looking place in the loop (a hash of its first file), and moves what is on air when it deploys.
- The player remembers the channel in `sessionStorage` and tunes in again after a page change. A browser that blocks autoplay shows the play button instead.
- Only one player runs at a time. The radio stops for a native `<audio>` or for Webamp (`webamp:play`), and pauses them when it starts (`radio:play`).

### Release Posts

`eleventy.config.js` adds a virtual template to `src/posts/` for each release in `@tyleretters/discography`. `lib/releasePosts.js` writes its Markdown. There are no files for these posts, but they have the same layout, permalinks, collections and feeds as the others. To change a post, change the release in the discography package, publish it and bump it here. Do not add a Markdown file for a release: its post would be there twice.

Project links use the canonical slugs in `src/data/projects.js`, because project pages exist only for those. A discography project missing from that file fails the build.

### Videos

`/video/` shows the `releaseVideos` collection (each release's `videos` in the discography, newest first), then the videos in `src/pages/video.md`. List a video there only if it belongs to no release. `test/collections.test.js` fails on a video that is in both.

### Deployment

The site deploys to a Cloudflare Worker (Workers Static Assets), not Cloudflare Pages. `deploy.yml` reads `CLOUDFLARE_API_TOKEN` from the `production` environment, so only the deploy job can see it.

The Worker entry point (`worker/index.js`) strips `/rm_ation` from prefixed requests and forwards them to the `ASSETS` binding, re-prefixing the `Location` of any redirect ASSETS returns (e.g. `html_handling`'s `/about` → `/about/`) so clients take one hop, not two. It serves `/images/*` and `/img-optimized/*` from the `IMAGES` R2 binding through the edge cache instead.

The Worker also:

- Redirects plain HTTP on `nor.the-rn.info` to HTTPS, and sends the apex and `www.` straight to `https://nor.the-rn.info/rm_ation/`. `localhost` keeps HTTP for `npm run worker:dev`. That script passes `--infer-origin-from-routes=false`: without it, wrangler gives the Worker the production host (`http://nor.the-rn.info`) as the request URL, and every request redirects to itself. HSTS has `includeSubDomains`, so every `the-rn.info` host must serve HTTPS. Links and embeds must use `https:` (`check:dist` fails on `http:`). Link to a Wayback Machine copy if a host has no HTTPS. `test/worker.test.js` covers the redirects and headers.
- Adds security headers to every response. The CSP is enforced (`CSP_HEADER`), so a host missing from `contentSecurityPolicy` is blocked. Add a new embed or media host to it before you embed it. The policy allows Cloudflare's Web Analytics hosts and carries a per-response nonce, which Cloudflare adds to its injected JavaScript Detections script.
- Sets `Cache-Control: public, max-age=31536000, immutable` on URLs with a `ver` query value and on `/fonts/*`. Change a font's file name when its content changes. A file without `?ver=` keeps the ASSETS default (`max-age=0, must-revalidate`).
- The `ver` value comes from the `assetVersion` shortcode (`lib/assetVersion.js`): a hash of the files you pass it, so a deploy that does not change a file keeps it cached. Pass every file the URL serves or imports. Under `wrangler dev`, a changed file needs a full `npm run build` to get a new `ver`. ASSETS ignores the query string, so the `ver` must come from the file it names.
- Serves `/.well-known/security.txt` on every host from `dist/security.txt` (`src/security.txt.njk`). Its `Expires` value is 364 days after the build. `deploy.yml` also runs on the 1st of each month, but GitHub stops scheduled runs after 60 days without a commit, so deploy by hand at least once a year.

Webamp is a devDependency. `eleventy.config.js` copies its bundle to `/scripts/vendor/webamp.mjs`, and `webamp-init.js` imports it with its own `?ver=` value. That value hashes both `webamp-init.js` and the Webamp bundle (`release.njk`, the only layout that loads it), so a Webamp upgrade alone also changes it.

### R2 asset buckets

Release media (cover art, MP3/WAV, zip downloads) is served from two Cloudflare R2 buckets with custom domains:

- `assets.the-rn.info` → `intertext` bucket
- `dl.the-rn.info` → `northerninformation` bucket

CORS is owned **only** by each bucket's own CORS Policy (Cloudflare dashboard → R2 → bucket → Settings → CORS Policy). Do not add zone-level Transform Rules or Page Rules that set `Access-Control-*` headers for these hostnames — during the AWS → R2 migration there was a temporary Transform Rule on the `the-rn.info` zone (`R2 assets — force CORS allow-origin`) that layered headers on top of R2's, producing duplicate `Access-Control-Allow-Origin` response headers and browser CORS errors (Webamp's Web Audio fetch was the canary). The rule was removed once R2 CORS was configured; don't reintroduce it.

Each bucket must keep a **single rule with `AllowedOrigins: ["*"]`** (the assets are public, unauthenticated media). Two overlapping rules on the same bucket would re-create the duplicate-header problem.

Verify with:

```bash
curl -sI -H "Origin: https://nor.the-rn.info" <asset-url> | grep -i '^access-control'
```

Expect exactly one of each `access-control-*` header. Edge cache (`cf-cache-status: HIT`) can mask policy changes — purge the affected URLs after editing.

R2 only sends `Access-Control-Allow-Origin` (and `Vary: Origin`) when the request carries an `Origin` header. A plain `<audio src>` makes a non-CORS request, the browser caches that header-less response, and Webamp's later CORS fetch of the same URL is then blocked. That's why the `<audio>` elements in `release.njk` set `crossorigin="anonymous"` — keep it on any element that loads R2 media Webamp also reads.

## Accessibility

The site follows WCAG 2.1 Level AA with several AAA enhancements:

- **Focus styles** - Yellow outline (`outline-yellow-300`) on all interactive elements, including the Pagefind search input (`--pf-outline-focus` in `src/styles/pagefind.css`)
- **Color contrast** (Tailwind v4 OKLCH values) - Gray-400 on black (8.1:1 AAA), Yellow-300 links on black (15.9:1 AAA). White text on the Red-600 active and hover states (4.8:1 AA). Keep white text off Red-500 (3.8:1); the footer's Red-500 hover uses black text (5.5:1 AA)
- **Reduced motion** - `prefers-reduced-motion` disables grain, spectrum, and transition animations (including on pseudo-elements)
- **Semantic HTML** - Proper landmarks, `<time datetime>` only for machine-readable dates, `aria-current="page"`, `aria-hidden` on decorative elements (`rule.njk`, `spectrum.njk`)
- **One `<h1>` per page** - The masthead is not a heading. Every layout renders the page's own `<h1>`; layouts without a visible title use `<h1 class="sr-only">{{ title }}</h1>`. Headings don't skip levels (Chronofile entries are `<h3>` under year `<h2>`s)
