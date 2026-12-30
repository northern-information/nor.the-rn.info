// The radio: two channels that loop the discography by the UTC clock. There is
// no stream. Every visitor works out what is on air from the time, then plays
// that file from that position. lib/radio.js builds the schedule.

const STORAGE_KEY = 'radio-channel'
const TICK_MS = 1000
const RETRY_MS = 10_000
// How far playback may be from the clock before it seeks. A stall on a slow
// connection should not make the player seek again and again.
const MAX_DRIFT = 15
const SCHEDULE_HOURS = 24

/** What a channel plays at `now` (ms since the epoch). Times are in seconds. */
export function onAir(channel, now) {
  const time = (now / 1000) % channel.duration
  const showIndex = channel.shows.findLastIndex((show) => show.start <= time)
  const show = channel.shows[showIndex]
  const track = show.tracks.findLast((track) => track.start <= time)
  return { showIndex, show, track, time, offset: time - track.start }
}

/** Shows from the one on air until `hours` from now, with start and end in ms. */
export function upcoming(channel, now, hours) {
  const { showIndex, show, time } = onAir(channel, now)
  const list = []
  let start = now - (time - show.start) * 1000
  for (let i = showIndex; start < now + hours * 3_600_000; i++) {
    const next = channel.shows[i % channel.shows.length]
    const duration = next.tracks.reduce((sum, track) => sum + track.duration, 0)
    const end = start + duration * 1000
    list.push({ show: next, start, end })
    start = end
  }
  return list
}

/** Seconds that `position` in the loop is behind the clock (negative: ahead). */
export function drift(channel, position, now) {
  const half = channel.duration / 2
  const behind = (now / 1000 - position) % channel.duration
  if (behind > half) return behind - channel.duration
  if (behind < -half) return behind + channel.duration
  return behind
}

const formatTime = (ms) =>
  new Date(ms).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })

const formatDay = (ms) =>
  new Date(ms).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

// Storage can be blocked. The radio then stops when the page changes.
const remember = (number) => {
  try {
    if (number) sessionStorage.setItem(STORAGE_KEY, number)
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Blocked.
  }
}

const recall = () => {
  try {
    return Number(sessionStorage.getItem(STORAGE_KEY))
  } catch {
    return 0
  }
}

const element = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

async function initRadio(root) {
  const response = await fetch(root.dataset.schedule)
  if (!response.ok) throw new Error(`schedule: HTTP ${response.status}`)
  const channels = await response.json()
  const showUrl = (show) => root.dataset.base + show.url.slice(1)

  // Not in the document, so webamp-init.js does not add it to its playlist.
  // The CORS mode matches the release pages, which share its cached files.
  const audio = new Audio()
  audio.crossOrigin = 'anonymous'

  let playing = null // { channel, track }
  let retryAt = 0

  const rowOf = (channel) =>
    root.querySelector(`[data-channel="${channel.number}"]`)

  function renderBar() {
    const now = Date.now()
    for (const channel of channels) {
      const row = rowOf(channel)
      const { show, track } = onAir(channel, now)
      const isPlaying = playing?.channel === channel
      const end = upcoming(channel, now, 0.001)[0].end
      row.classList.toggle('is-playing', isPlaying)
      row
        .querySelector('button')
        .setAttribute(
          'aria-label',
          `${isPlaying ? 'Stop' : 'Play'} channel ${channel.number}, ${channel.name}`
        )
      row.querySelector('.radio-title').textContent = show.title
      row.querySelector('.radio-track').textContent =
        track.title === show.title ? show.artist : track.title
      row.querySelector('.radio-until').textContent = `until ${formatTime(end)}`
    }
  }

  function setMediaSession({ show, track }, channel) {
    if (!('mediaSession' in navigator)) return
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: show.artist,
      album: `Northern Information Radio ${channel.number}`,
      artwork: [{ src: show.cover }],
    })
    navigator.mediaSession.setActionHandler('play', () => tune(channel))
    navigator.mediaSession.setActionHandler('pause', stop)
    // Live: another player on the page may have set these.
    for (const action of [
      'seekbackward',
      'seekforward',
      'previoustrack',
      'nexttrack',
    ]) {
      navigator.mediaSession.setActionHandler(action, null)
    }
  }

  async function start(channel, show, track, offset) {
    playing = { channel, track }
    retryAt = Date.now() + RETRY_MS
    audio.src = track.src
    audio.currentTime = offset
    setMediaSession({ show, track }, channel)
    renderBar()
    try {
      await audio.play()
    } catch (error) {
      // The browser wants a click first, for example after a page change.
      if (error.name === 'NotAllowedError') stop()
    }
  }

  function tune(channel) {
    const { show, track, offset } = onAir(channel, Date.now())
    remember(channel.number)
    document.dispatchEvent(new CustomEvent('radio:play'))
    return start(channel, show, track, offset)
  }

  function halt() {
    playing = null
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    renderBar()
  }

  function stop() {
    remember(null)
    halt()
  }

  // Files are up to a second off their listed length. Go straight to the next
  // one, unless the clock is somewhere else.
  audio.addEventListener('ended', () => {
    if (!playing) return
    const { channel, track } = playing
    const position = (track.start + track.duration) % channel.duration
    if (Math.abs(drift(channel, position, Date.now())) > MAX_DRIFT) {
      tune(channel)
      return
    }
    const next = onAir(channel, position * 1000)
    start(channel, next.show, next.track, 0)
  })

  function followClock() {
    if (!playing) return
    const now = Date.now()
    if (now < retryAt) return
    const { channel, track } = playing
    const position = track.start + audio.currentTime
    const overran = audio.currentTime > track.duration + MAX_DRIFT
    if (
      audio.error ||
      overran ||
      Math.abs(drift(channel, position, now)) > MAX_DRIFT
    ) {
      tune(channel)
    }
  }

  for (const channel of channels) {
    rowOf(channel)
      .querySelector('button')
      .addEventListener('click', () => {
        if (playing?.channel === channel) stop()
        else tune(channel)
      })
  }

  // One player at a time. Webamp plays outside the DOM, so it sends its own
  // event (webamp-init.js).
  document.addEventListener('play', () => playing && stop(), true)
  document.addEventListener('webamp:play', () => playing && stop())
  document.addEventListener('radio:play', () => {
    document.querySelectorAll('audio').forEach((other) => other.pause())
  })

  // A page kept in the back/forward cache must not play on when it returns.
  window.addEventListener('pagehide', halt)
  const resume = () => {
    const channel = channels.find(({ number }) => number === recall())
    if (channel) tune(channel)
  }
  window.addEventListener('pageshow', (event) => event.persisted && resume())

  const schedules = channels
    .map((channel) => ({
      channel,
      section: document.querySelector(
        `[data-radio-schedule="${channel.number}"]`
      ),
    }))
    .filter(({ section }) => section)

  function renderSchedule({ channel, section }) {
    const now = Date.now()
    const { show, track } = onAir(channel, now)

    const cover = element('img', 'aspect-square w-full object-cover')
    cover.src = show.cover
    cover.alt = `${show.title} cover`
    const link = element('a', 'block w-2/5 shrink-0')
    link.href = showUrl(show)
    link.append(cover)
    const nowPlaying = element('p', 'min-w-0 px-2 md:px-4')
    nowPlaying.append(
      element('span', 'font-mono text-sm text-gray-400', 'On air now'),
      element('br'),
      element('span', 'text-2xl font-bold', show.title),
      element('br'),
      element(
        'span',
        'text-gray-400',
        track.title === show.title
          ? show.artist
          : `${show.artist}: ${track.title}`
      )
    )
    section.querySelector('.radio-on-air').replaceChildren(link, nowPlaying)

    let day = formatDay(now)
    const rows = []
    upcoming(channel, now, SCHEDULE_HOURS).forEach(
      ({ show, start, end }, index) => {
        if (index > 0 && formatDay(start) !== day) {
          day = formatDay(start)
          rows.push(element('li', 'px-2 pt-6 pb-2 font-bold', day))
        }
        const row = element('li', `radio-show${index ? '' : ' is-on-air'}`)
        const link = element('a')
        link.href = showUrl(show)
        const details = element('span')
        details.append(
          element('span', 'radio-show-title font-semibold', show.title),
          element('br'),
          element('span', 'text-sm text-gray-400', show.artist)
        )
        link.append(
          element(
            'span',
            'font-mono text-sm text-gray-400',
            `${formatTime(start)}–${formatTime(end)}`
          ),
          details
        )
        row.append(link)
        rows.push(row)
      }
    )
    section.querySelector('.radio-shows').replaceChildren(...rows)
  }

  // Redraw only on a new track, so that the focused link keeps the focus.
  const onAirNow = () =>
    channels.map((channel) => onAir(channel, Date.now()).track.src).join()
  let drawn = ''
  function render() {
    const current = onAirNow()
    if (current === drawn) return
    drawn = current
    renderBar()
    schedules.forEach(renderSchedule)
  }

  // The playing row sticks to the top once the header is out of view.
  new IntersectionObserver(([{ isIntersecting }]) => {
    root.classList.toggle('is-stuck', !isIntersecting)
  }).observe(root)

  render()
  resume()
  setInterval(() => {
    render()
    followClock()
  }, TICK_MS)
}

const root = globalThis.document?.getElementById('radio')
if (root) {
  initRadio(root).catch((error) => console.error('[radio]', error))
}
