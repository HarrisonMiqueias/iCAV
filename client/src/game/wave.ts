import { useGameStore } from '../store'

/** Duração do aceno (ms). */
export const WAVE_DURATION_MS = 1800

const waveTimers = new Map<string, number>()

/** Inicia (ou reinicia) a animação de aceno de um jogador. */
export function triggerWave(id: string) {
  if (!id) return

  const store = useGameStore.getState()
  if (!store.players[id]) return
  store.setPlayerWaving(id, true)

  const previous = waveTimers.get(id)
  if (previous !== undefined) window.clearTimeout(previous)

  const timer = window.setTimeout(() => {
    waveTimers.delete(id)
    const current = useGameStore.getState()
    if (current.players[id]) current.setPlayerWaving(id, false)
  }, WAVE_DURATION_MS)

  waveTimers.set(id, timer)
}
