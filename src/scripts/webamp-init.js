function parseDuration(timeStr) {
  if (!timeStr) return undefined
  const parts = timeStr.split(':').map(Number)
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  return undefined
}

// Lock screen, Control Center and Bluetooth "Now Playing" metadata. Without
// it, iOS shows the site's touch icon instead of the cover.
function setMediaSession(meta, handlers) {
  if (!('mediaSession' in navigator)) return
  const { title, artist, album, artwork } = meta
  navigator.mediaSession.metadata = new MediaMetadata({
    title,
    artist,
    album,
    artwork: artwork ? [{ src: artwork }] : [],
  })
  for (const action of [
    'play',
    'pause',
    'seekbackward',
    'seekforward',
    'previoustrack',
    'nexttrack',
  ]) {
    try {
      navigator.mediaSession.setActionHandler(action, handlers[action] || null)
    } catch {
      // Unsupported action.
    }
  }
}

function audioMeta(audio) {
  return {
    title:
      audio.dataset.title ||
      document.querySelector('h1')?.textContent?.trim() ||
      'Unknown',
    artist: audio.dataset.artist || '',
    album: audio.dataset.album || '',
    artwork: audio.dataset.artwork || '',
  }
}

// The native <audio> players, which work without Webamp.
function initNativeMediaSession(audioElements) {
  audioElements.forEach((audio) => {
    audio.addEventListener('play', () => {
      const seek = (delta) => {
        audio.currentTime = Math.max(0, audio.currentTime + delta)
      }
      setMediaSession(audioMeta(audio), {
        play: () => audio.play(),
        pause: () => audio.pause(),
        seekbackward: () => seek(-10),
        seekforward: () => seek(10),
      })
    })
  })
}

async function initWebamp() {
  const target = document.getElementById('webamp-target')
  if (!target) return

  const audioElements = document.querySelectorAll('audio')
  if (audioElements.length === 0) return

  initNativeMediaSession(audioElements)

  let Webamp
  try {
    // This module's `?ver=` hashes both files (release.njk), so pass it on.
    const { search } = new URL(import.meta.url)
    const module = await import(`./vendor/webamp.mjs${search}`)
    Webamp = module.default
  } catch (err) {
    console.error('[webamp] import failed:', err)
    return
  }

  if (!Webamp.browserIsSupported()) return

  const tracks = []
  const audioEls = []

  audioElements.forEach((audio) => {
    const src = audio.src || audio.querySelector('source')?.src
    if (!src) return

    const { title, artist, album, artwork } = audioMeta(audio)
    const duration = parseDuration(audio.dataset.duration)

    tracks.push({
      url: src,
      metaData: { artist, title, album, albumArtUrl: artwork },
      ...(duration !== undefined && { duration }),
    })

    audioEls.push(audio)
  })

  if (tracks.length === 0) return

  try {
    const webamp = new Webamp({
      initialTracks: tracks,
      windowLayout: {
        main: { position: { top: 0, left: 0 } },
        equalizer: { position: { top: 116, left: 0 } },
        playlist: { position: { top: 232, left: 0 } },
      },
    })
    await webamp.renderWhenReady(target)

    // Not Webamp's own enableMediaSession: its action handlers would also
    // control Webamp while a native <audio> player is the one playing.
    const webampHandlers = {
      play: () => webamp.play(),
      pause: () => webamp.pause(),
      seekbackward: () => webamp.seekBackward(10),
      seekforward: () => webamp.seekForward(10),
      previoustrack: () => webamp.previousTrack(),
      nexttrack: () => webamp.nextTrack(),
    }
    let currentTrack = null
    function claimMediaSession() {
      if (!currentTrack) return
      const { title, artist, album, albumArtUrl } = currentTrack.metaData
      setMediaSession(
        { title, artist, album, artwork: albumArtUrl },
        webampHandlers
      )
    }
    webamp.onTrackDidChange((track) => {
      currentTrack = track
      if (webamp.getMediaStatus() === 'PLAYING') claimMediaSession()
    })
    // Webamp has no public play event, so watch its store for the change to
    // PLAYING. That covers pressing play on a track that is already loaded.
    let wasPlaying = false
    webamp.store?.subscribe?.(() => {
      const playing = webamp.getMediaStatus() === 'PLAYING'
      if (playing && !wasPlaying) {
        claimMediaSession()
        document.dispatchEvent(new CustomEvent('webamp:play'))
      }
      wasPlaying = playing
    })

    // The radio (radio.js) stops on webamp:play, and Webamp on radio:play.
    document.addEventListener('radio:play', () => webamp.pause())

    // Webamp can render #webamp outside the target.
    const webampEl = document.querySelector('#webamp')
    if (webampEl && !target.contains(webampEl)) {
      target.appendChild(webampEl)
    }

    // The positioned ancestor of a Webamp window.
    function findTransformWrapper(el) {
      let node = el.parentElement
      while (node && node !== webampEl) {
        if (node.style.transform || node.style.position === 'absolute')
          return node
        node = node.parentElement
      }
      return el.parentElement
    }

    const windowPositions = [
      { id: 'main-window', top: '0px', left: '0px' },
      { id: 'equalizer-window', top: '116px', left: '0px' },
      { id: 'playlist-window', top: '232px', left: '0px' },
    ]

    function measureNativeHeight() {
      let maxBottom = 0
      for (const { id } of windowPositions) {
        const win = document.getElementById(id)
        if (!win) continue
        const wrapper = findTransformWrapper(win)
        if (wrapper) {
          const top = parseInt(wrapper.style.top, 10) || 0
          const height = win.offsetHeight || 0
          maxBottom = Math.max(maxBottom, top + height)
        }
      }
      return maxBottom || 348
    }

    function enforcePositions() {
      for (const { id, top, left } of windowPositions) {
        const win = document.getElementById(id)
        if (!win) continue
        const wrapper = findTransformWrapper(win)
        if (wrapper) {
          wrapper.style.setProperty('transform', 'none', 'important')
          wrapper.style.setProperty('top', top, 'important')
          wrapper.style.setProperty('left', left, 'important')
        }
      }

      // Keep #webamp in document flow.
      if (webampEl) {
        webampEl.style.setProperty('position', 'relative', 'important')
        webampEl.style.setProperty('top', 'auto', 'important')
        webampEl.style.setProperty('left', 'auto', 'important')

        const nativeHeight = measureNativeHeight()
        webampEl.style.setProperty('transform', 'none', 'important')
        webampEl.style.height = nativeHeight + 'px'

        target.style.height = nativeHeight + 'px'
        target.style.marginBottom = '1rem'
        target.style.overflow = 'hidden'
      }

      const desktop = document.querySelector('.webamp-desktop')
      if (desktop) desktop.style.setProperty('display', 'none', 'important')
    }

    enforcePositions()

    const observer = new MutationObserver(enforcePositions)
    observer.observe(webampEl || document.body, {
      attributes: true,
      attributeFilter: ['style'],
      subtree: true,
    })

    let frames = 0
    function frameLoop() {
      enforcePositions()
      if (++frames < 10) requestAnimationFrame(frameLoop)
    }
    requestAnimationFrame(frameLoop)

    window.addEventListener('resize', enforcePositions)

    webamp.onClose(() => {
      observer.disconnect()
      window.removeEventListener('resize', enforcePositions)
      target.style.height = ''
      target.style.marginBottom = ''
    })
  } catch (err) {
    console.error('[webamp-init] error:', err)
  }
}

initWebamp()
