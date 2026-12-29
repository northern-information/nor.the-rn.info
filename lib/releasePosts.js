// A blog post for each release in @tyleretters/discography, built with the
// site. The posts are virtual templates in src/posts/, so they get the same
// layout, permalink, collections and feeds as the Markdown files there. To
// change a post's text, change the release in the discography package.

import { getReleaseTimestamp } from './dates.js'

// Styled Unicode (Mathematical Script, Fraktur) as plain letters, for alt text:
// screen readers spell the styled letters out or skip them.
const toPlainLetters = (text) =>
  text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')

// "00:03:45" -> "3:45"
const formatDuration = (length) =>
  (length || '').replace(/^00:/, '').replace(/^0/, '')

const getPostContent = (release, projectSlug) => {
  const { title, tracks = [] } = release
  const section = (heading, text) =>
    text?.trim() ? [`## ${heading}`, text.trim()] : []

  return [
    `![${toPlainLetters(title)}](${release.cover_url})`,
    [
      `**${release.type}** by **[${release.project}](/project/${projectSlug}/)**`,
      [release.label, release.format].filter(Boolean).join(' · '),
    ].join('\n'),
    `[Listen & Download](/music/${release.project_slug}/${release.release_slug}/)`,
    ...section(
      'Tracklist',
      tracks
        .map((track) => {
          const duration = formatDuration(track.length)
          return `${track.number}. ${track.title}${duration && ` (${duration})`}`
        })
        .join('\n')
    ),
    ...section('Notes', release.notes),
    ...section('Credits', release.credits),
  ].join('\n\n')
}

// Unknown months and days ("02006-??-??") become January 1st.
export function getReleasePost(release, projectSlug) {
  const date = new Date(getReleaseTimestamp(release.released))
  return {
    file: `${date.toISOString().slice(0, 10)}-${release.release_slug}.md`,
    content: getPostContent(release, projectSlug),
    data: {
      title: release.title,
      date,
      // The Edit link. There is no Markdown file to edit.
      editPath: 'lib/releasePosts.js',
    },
  }
}
