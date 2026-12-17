import { localState } from './localState'
import { standUp } from './seating'
import { poopPlayer } from '../socket'
import { useGameStore } from '../store'

/** Tempo que o bolo fica no chão (ms). */
export const POOP_DURATION_MS = 20_000

/** Duração da pose agachada do avatar (ms). */
export const POOP_ANIM_MS = 1600

/** Intervalo mínimo entre usos da tecla Y (anti-spam). */
export const POOP_COOLDOWN_MS = 1200

const animTimers = new Map<string, number>()
let lastPoopAt = 0

/** Shift + Y: sai do assento (se estiver sentado) e pede a ação ao servidor. */
export function requestPoop() {
  if (localState.knocked) return

  const now = Date.now()
  if (now - lastPoopAt < POOP_COOLDOWN_MS) return
  lastPoopAt = now

  if (localState.seatId) standUp()
  localState.target = null
  poopPlayer()
}

interface PoopedPayload {
  id: string
  poopId: string
  x: number
  z: number
  durationMs?: number
}

/**
 * Recebido por todos quando alguém usa a tecla Y: adiciona o bolo no chão e
 * faz o avatar agachar por um instante.
 */
export function triggerPoop(payload: PoopedPayload) {
  if (!payload?.id || !payload?.poopId) return

  const store = useGameStore.getState()
  const durationMs = payload.durationMs ?? POOP_DURATION_MS

  store.addPoop({
    id: payload.poopId,
    x: Number(payload.x) || 0,
    z: Number(payload.z) || 0,
    durationMs,
    by: payload.id,
  })

  if (payload.id === store.selfId) {
    localState.pooping = true
    localState.target = null
  }

  store.setPlayerPooping(payload.id, true)

  const previous = animTimers.get(payload.id)
  if (previous !== undefined) window.clearTimeout(previous)

  const timer = window.setTimeout(() => {
    animTimers.delete(payload.id)
    const current = useGameStore.getState()
    if (current.players[payload.id]) {
      current.setPlayerPooping(payload.id, false)
    }
    if (payload.id === current.selfId) {
      localState.pooping = false
    }
  }, POOP_ANIM_MS)

  animTimers.set(payload.id, timer)
}

/** Cancela a pose agachada (ex.: o jogador levou uma pancada). */
export function cancelPoopAnimation(id: string) {
  const previous = animTimers.get(id)
  if (previous !== undefined) {
    window.clearTimeout(previous)
    animTimers.delete(id)
  }
  const store = useGameStore.getState()
  if (store.players[id]) store.setPlayerPooping(id, false)
  if (id === store.selfId) localState.pooping = false
}
