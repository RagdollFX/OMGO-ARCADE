// Server-Browser: fragt die öffentlichen Lobbys beim Arena-Server ab, solange man verbunden ist und in
// keiner Lobby steckt. Wird von OMGO WARFARE und OMGO RACING genutzt (gleiches Nachrichtenformat:
// → { t: 'list' }, ← { t: 'lobbies', list }).
import { ref, watch, onBeforeUnmount } from 'vue'

const POLL_MS = 2500

export function useLobbyBrowser(conn) {
  const lobbies = ref([])
  const loaded = ref(false)
  let timer = null

  const off = conn.on('lobbies', (msg) => {
    lobbies.value = Array.isArray(msg.list) ? msg.list : []
    loaded.value = true
  })

  function refresh() {
    conn.send({ t: 'list' })
  }

  function stop() {
    clearInterval(timer)
    timer = null
  }

  watch(
    () => conn.state.status === 'open' && !conn.state.lobby,
    (browsing) => {
      stop()
      if (!browsing) return
      refresh()
      timer = setInterval(refresh, POLL_MS)
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    stop()
    off()
  })

  return { lobbies, loaded, refresh }
}
