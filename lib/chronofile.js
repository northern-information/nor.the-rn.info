const startYear = (dates) => dates.split(' - ')[0]

const titleYear = (title) => {
  const match = title.match(/ (\d{4})$/)
  return match ? `0${match[1]}` : undefined
}

/**
 * Every project, playlist and download, grouped by the year it began, newest
 * year first. Within a year the order is projects, playlists, downloads.
 */
export function buildChronofile({ endeavors, playlists, resources }) {
  const entries = [
    ...endeavors.map((endeavor) => ({
      ...endeavor,
      year: startYear(endeavor.dates),
      // A single year repeats the year column.
      range: endeavor.dates.includes(' - ') ? endeavor.dates : undefined,
    })),
    ...playlists.map((playlist) => ({
      ...playlist,
      type: 'Playlist',
      year: playlist.year ?? titleYear(playlist.title),
    })),
    ...resources.map((resource) => ({ ...resource, type: 'File' })),
  ]

  return [...Map.groupBy(entries, (entry) => entry.year)]
    .map(([year, entries]) => ({ year, entries }))
    .sort((a, b) => b.year.localeCompare(a.year))
}
