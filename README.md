# [https://nor.the-rn.info/rm_ation](https://nor.the-rn.info/rm_ation)

See `./CLAUDE.md` for more.

## Develop

Site images live in Cloudflare R2, not in git. See "Image workflow" below.

History was rewritten on 02026-11-03 to remove about 900 MB of images (first new commit `204c0d0`). A clone from before that date still holds the old history: delete it and clone again, and do not push from it.

```zsh
git clone git@github.com:northern-information/nor.the-rn.info.git
npm ci
npm run images:download   # optional: local copies of the R2 images
npm run dev
```

`npm run images:download` fetches every file in `images.manifest.json` from `https://assets.the-rn.info/site/` that is not local yet. No Cloudflare login is necessary. Add `-- --originals` to fetch only the originals (about a third of the size); the dev server redirects missing derivatives to R2.

### Node version

Pinned to an exact patch in `.node-version`, `.nvmrc`, and `package.json` `engines.node` — all three must stay in sync. CI reads `.nvmrc`. See `CLAUDE.md` for details.

## Build

```zsh
npm run build
```

The build reads image metadata from `images.manifest.json` and does not process images.

## Check

```zsh
npm run lint           # ESLint and markdownlint
npm run pretty:check   # Prettier (npm run pretty fixes it)
npm test
npm run check:dist     # after npm run build
```

CI runs all of them on every PR (`.github/workflows/check.yml`). See `CLAUDE.md` for what each one covers.

## Image workflow

1. Add the original to `src/images/foo.jpg` (gitignored)
2. Reference it root-relative and without the prefix: `![alt](/images/foo.jpg)`
3. Run `npm run images` — processes `src/images/` with eleventy-img, uploads new files to R2, and updates `images.manifest.json` (needs `wrangler login`)
4. Commit the page and `images.manifest.json`, never the image files

`npm run check:repo` fails a PR that tracks a file under `src/images/` or `src/img-optimized/`, any other image except the favicon, touch icon and logo, or any file over 1 MB.

The Worker serves `/images/*` and `/img-optimized/*` from R2. A build fails when a page references an image that is not in the manifest. `npm run dev` serves local files from `src/images/` and `src/img-optimized/` and redirects missing ones to `https://assets.the-rn.info/site/`.

Remote images (release covers on the R2 asset buckets) are skipped by the transform — they pass through unchanged.

## Generating release posts

```zsh
npm run generate-release-posts
```

Scaffolds blog posts from new entries in `@tyleretters/discography`. See `scripts/generate-release-posts.js`.

## Search

[Pagefind](https://pagefind.app) builds a static search index during `npm run build` and powers the UI on `/search/`. No server required.

## Deploy

Automatic on push to `main` via GitHub Actions (`.github/workflows/deploy.yml`), and on the 1st of each month. The workflow first runs every check in `.github/workflows/check.yml` (signatures, `check:repo`, lint, Prettier, tests, build, `check:dist`), then `wrangler deploy` (via `cloudflare/wrangler-action`) to push `dist/` to a Cloudflare Worker (`northern-information`) using Workers Static Assets. The deploy does not upload images; `npm run images` does that before the merge.

The Worker code is a thin shim at `worker/index.js`: it strips the `/rm_ation/` prefix from incoming requests and forwards to the `ASSETS` binding, and 301-redirects unprefixed paths and the `the-rn.info` / `www.the-rn.info` aliases to the prefixed canonical URL. It serves `/images/*` and `/img-optimized/*` from the `IMAGES` R2 binding (`intertext` bucket, `site/` prefix) through the edge cache. Config is in `wrangler.jsonc`, which also sets the account ID, the R2 binding, and the hostname bindings (`nor.the-rn.info/*`, `the-rn.info/*`, `www.the-rn.info/*`) via Workers Routes on the `the-rn.info` zone.

Required secret: `CLOUDFLARE_API_TOKEN` in the `production` environment (repository Settings → Environments → production). Create it in the Cloudflare dashboard under Manage Account → Account API Tokens → Create Token, using the **Edit Cloudflare Workers** template. Scope the account and zone resources down to this site.

To preview the Worker locally against a built `dist/`:

```zsh
npm run build
node scripts/upload-images.js --local   # fill wrangler's local R2, once
npm run worker:dev
# open http://localhost:8787/rm_ation/
```

For day-to-day editing, keep using `npm run dev` (Eleventy + Tailwind). The dev server serves the site under the `/rm_ation/` `pathPrefix` and redirects `/` there.

### Files to Remember

```zsh
eleventy.config.js
./images.manifest.json
./lib/dates.js
./lib/images.js
./src/data/projects.js
./src/data/site.js
./src/music/index.njk
./src/pages/pages.11tydata.js
./src/posts/posts.11tydata.js
./scripts/generate-release-posts.js
```
