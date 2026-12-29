import { createHash } from 'node:crypto'

const toSeconds = (length) =>
  length.split(':').reduce((total, part) => total * 60 + Number(part), 0)

// The only entity in discography titles. The player sets titles as plain text.
const plainText = (title) => title.replaceAll('&num;', '#')

const hash = (text) => createHash('sha256').update(text).digest('hex')

const CHANNELS = [
  { number: 1, name: 'Mixes', includes: (release) => release.type === 'Mix' },
  { number: 2, name: 'Records', includes: (release) => release.type !== 'Mix' },
]

// A record is one show. A mix that comes in parts is one show per part, so
// that a ten-hour release does not take over the channel for ten hours.
const toShows = (release) => {
  const tracks = release.tracks
    .filter((track) => track.mp3_url)
    .map((track) => ({
      title: plainText(track.title),
      src: track.mp3_url,
      duration: toSeconds(track.length),
    }))
  const show = {
    title: plainText(release.title),
    artist: release.project,
    url: `/music/${release.project_slug}/${release.release_slug}/`,
    cover: release.cover_url,
  }
  if (release.type !== 'Mix') return tracks.length ? [{ ...show, tracks }] : []
  return tracks.map((track) => ({
    ...show,
    title: track.title,
    tracks: [track],
  }))
}

/**
 * The two radio channels: every MP3 in the discography as an endless loop of
 * shows. `start` is in seconds, from the start of the loop. The order is a hash
 * of the first file, so it looks shuffled but is the same in every build.
 */
export function buildRadio(discography) {
  return CHANNELS.map(({ number, name, includes }) => {
    let clock = 0
    const shows = discography
      .filter(includes)
      .flatMap(toShows)
      .map((show) => ({ show, key: hash(show.tracks[0].src) }))
      .sort((a, b) => a.key.localeCompare(b.key))
      .map(({ show }) => ({
        ...show,
        start: clock,
        tracks: show.tracks.map((track) => {
          const start = clock
          clock += track.duration
          return { ...track, start }
        }),
      }))
    return { number, name, duration: clock, shows }
  })
}
