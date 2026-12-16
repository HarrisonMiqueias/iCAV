import { localState } from './localState'
import { cancelPoopAnimation } from './poop'
import { standUp } from './seating'
import { hitPlayer } from '../socket'
import { useGameStore } from '../store'

/** Tempo padrão caído no chão após receber uma pancada (ms). */
export const KNOCK_DURATION_MS = 5000

/** Distância máxima (em unidades) para conseguir bater em outro jogador. */
export const HIT_RANGE = 2.2

/** Duração do gesto de soco de quem bate (ms). */
export const PUNCH_DURATION_MS = 280

const punchTimers = new Map<string, number>()

let lastHitAt = 0

/** Mostra por um instante a animação de soco no jogador que bateu. */
export function triggerPunch(id: string, durationMs: number = PUNCH_DURATION_MS) {
  if (!id) return
  const store = useGameStore.getState()
  if (!store.players[id]) return

  store.setPlayerPunching(id, true)

  const previous = punchTimers.get(id)
  if (previous !== undefined) window.clearTimeout(previous)

  const timer = window.setTimeout(() => {
    punchTimers.delete(id)
    const current = useGameStore.getState()
    if (current.players[id]) current.setPlayerPunching(id, false)
  }, Math.max(80, Math.min(1000, Number(durationMs) || PUNCH_DURATION_MS)))

  punchTimers.set(id, timer)
}

/**
 * Bate no jogador mais próximo dentro do alcance curto (tecla G).
 * O avatar local vira para o alvo antes do golpe.
 */
export function tryHitNearbyPlayer() {
  if (localState.knocked) return

  const now = Date.now()
  if (now - lastHitAt < 700) return

  const store = useGameStore.getState()
  if (!store.selfId) return

  let targetId: string | null = null
  let bestDistance = HIT_RANGE
  let targetX = 0
  let targetZ = 0

  for (const player of Object.values(store.players)) {
    if (player.id === store.selfId) continue
    if (player.knocked) continue

    const distance = Math.hypot(
      player.x - localState.x,
      player.z - localState.z
    )
    if (distance <= bestDistance) {
      bestDistance = distance
      targetId = player.id
      targetX = player.x
      targetZ = player.z
    }
  }

  if (!targetId) return

  lastHitAt = now
  if (localState.seatId) standUp()

  const dx = targetX - localState.x
  const dz = targetZ - localState.z
  if (Math.hypot(dx, dz) > 0.01) {
    localState.rotation = Math.atan2(dx, dz)
  }
  localState.target = null
  triggerPunch(store.selfId)
  hitPlayer(targetId)
}

const knockTimers = new Map<string, number>()

/**
 * Derruba um jogador por `durationMs` e o levanta automaticamente depois.
 * Vale tanto para o jogador local quanto para os remotos (sincronizado).
 */
export function triggerKnock(id: string, durationMs: number = KNOCK_DURATION_MS) {
  if (!id) return

  const store = useGameStore.getState()
  if (!store.players[id]) return

  const duration = Math.max(500, Math.min(15_000, Number(durationMs) || KNOCK_DURATION_MS))

  cancelPoopAnimation(id)
  if (id === store.selfId) {
    // Se estava sentado, sai do assento antes de cair.
    if (localState.seatId) standUp()
    localState.target = null
    localState.knocked = true
  }

  store.setPlayerKnocked(id, true)

  const previous = knockTimers.get(id)
  if (previous !== undefined) window.clearTimeout(previous)

  const timer = window.setTimeout(() => {
    knockTimers.delete(id)
    const current = useGameStore.getState()
    if (current.players[id]) current.setPlayerKnocked(id, false)
    if (id === current.selfId) {
      localState.knocked = false
    }
  }, duration)

  knockTimers.set(id, timer)
}
