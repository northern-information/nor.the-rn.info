// The streaming links that identify one release, for schema.org `sameAs`.
// `sameAs` says "this is the same album", so a link to anything else (an
// artist, a home page, one video, another release) is left out.

// Links to the same album can differ in region, tracking or first video:
// the album's ID is YouTube's `list` value, or the last part of the path.
const getAlbumUrl = ({ platform, url }) => {
  const { origin, pathname, searchParams } = new URL(url)
  if (platform === 'Direct' || pathname.includes('/artist/')) return null
  if (platform !== 'YouTube') return `${origin}${pathname}`
  const list = searchParams.get('list')
  return list && `${origin}/playlist?list=${list}`
}

const getAlbumId = (stream) => {
  const url = getAlbumUrl(stream)
  // Bandcamp's last path part is unique only within one artist's host.
  return url && `${new URL(url).host}/${url.split(/[/=]/).at(-1)}`
}

// A link that two releases share is wrong for at least one of them, and the
// data cannot say which, so neither gets it.
export function getSameAs(release, releases) {
  const usedElsewhere = new Set(
    releases
      .filter(({ id }) => id !== release.id)
      .flatMap(({ streams = [] }) => streams.map(getAlbumId))
  )
  const urls = (release.streams ?? [])
    .filter((stream) => !usedElsewhere.has(getAlbumId(stream)))
    .map(getAlbumUrl)
    .filter(Boolean)
  return urls.length > 0 ? urls : undefined
}
