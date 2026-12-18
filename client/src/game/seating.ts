import { findWalkablePoint } from './collision'
import { localState } from './localState'
import { PLAYER_SCALE } from './world'
import { sendSeat } from '../socket'
import { useGameStore } from '../store'

/**
 * ============================================================================
 *  Assentos (cadeiras, sofás, poltrona e banquetas)
 * ============================================================================
 *  As posições espelham exatamente o mobiliário de `Decor.tsx`. O jogador
 *  senta com a tecla F quando está perto de um assento livre e levanta com F
 *  ou ao tentar andar.
 *
 *  `rotation` é a direção para onde o avatar olha sentado (mesma convenção do
 *  resto do jogo: 0 = +Z) e `height` é a altura do topo do assento no mundo.
 * ============================================================================
 */

export type SeatKind = 'chair' | 'sofa' | 'stool'

export interface Seat {
  id: string
  kind: SeatKind
  x: number
  z: number
  rotation: number
  /** Altura do topo do assento (unidades do mundo). */
  height: number
}

const PI = Math.PI

/** Distância máxima do jogador até o assento para conseguir sentar. */
export const SEAT_INTERACTION_RADIUS = 1.6

/**
 * Altura do grupo do avatar sentado.
 *
 * O quadril do modelo fica em y=0.5 local (0.875 no mundo com a escala do
 * avatar). Sentado, queremos o quadril apoiado no topo do assento.
 */
const HIP_WORLD_HEIGHT = 0.5 * PLAYER_SCALE
const SEAT_HIP_PADDING = 0.03

/** Monta a lista de assentos a partir da mesma geometria de `Decor.tsx`. */
function buildSeats(): Seat[] {
  const seats: Seat[] = []

  // --- Estações de trabalho (Workstation em [x, 0, -15], rotação PI) -------
  // Cadeira local em [0, 0, -1.2]: após rotação PI vira [0, 0, +1.2].
  for (const [i, x] of [9.6, 13.0, 16.4].entries()) {
    seats.push({
      id: `desk-chair-${i + 1}`,
      kind: 'chair',
      x,
      z: -15.0 + 1.2,
      rotation: PI,
      height: 0.51,
    })
  }

  // --- Segunda fileira de estações (rotação 0: cadeira ao norte) -----------
  for (const [i, x] of [8.0, 11.4, 14.8].entries()) {
    seats.push({
      id: `desk-chair-${i + 4}`,
      kind: 'chair',
      x,
      z: -10.2 - 1.2,
      rotation: 0,
      height: 0.51,
    })
  }

  // --- Cadeiras da mesa de reunião (centro -12.5, -12.5) -------------------
  const conferenceChairs: Array<{ x: number; z: number; rotation: number }> = [
    { x: -2.1, z: -1.95, rotation: 0 },
    { x: -0.7, z: -1.95, rotation: 0 },
    { x: 0.7, z: -1.95, rotation: 0 },
    { x: 2.1, z: -1.95, rotation: 0 },
    { x: -2.1, z: 1.95, rotation: PI },
    { x: -0.7, z: 1.95, rotation: PI },
    { x: 0.7, z: 1.95, rotation: PI },
    { x: 2.1, z: 1.95, rotation: PI },
    { x: -3.5, z: 0, rotation: PI / 2 },
    { x: 3.5, z: 0, rotation: -PI / 2 },
  ]
  for (const [i, chair] of conferenceChairs.entries()) {
    seats.push({
      id: `meeting-chair-${i + 1}`,
      kind: 'chair',
      x: -12.5 + chair.x,
      z: -12.5 + chair.z,
      rotation: chair.rotation,
      height: 0.51,
    })
  }

  // --- Banquetas do balcão (topo 0.64 + metade da espessura 0.03) ----------
  for (const [i, position] of [
    [10.2, 10.55],
    [12.5, 10.55],
    [14.8, 10.55],
  ].entries()) {
    seats.push({
      id: `counter-stool-${i + 1}`,
      kind: 'stool',
      x: position[0],
      z: position[1],
      rotation: PI,
      height: 0.67,
    })
  }

  // --- Banquetas da mesa alta (olhando para o centro 9.6, 14.5) ------------
  for (const [i, position] of [
    [8.6, 15.3],
    [10.6, 15.3],
  ].entries()) {
    seats.push({
      id: `high-stool-${i + 1}`,
      kind: 'stool',
      x: position[0],
      z: position[1],
      rotation: Math.atan2(9.6 - position[0], 14.5 - position[1]),
      height: 0.67,
    })
  }

  // --- Sofá do cantinho de estar do café (17, 16.3, rotação -PI/2) --------
  // Assentos locais em x = ±0.72, z = 0.04.
  for (const [i, localX] of [-0.72, 0.72].entries()) {
    seats.push({
      id: `cafe-sofa-${i + 1}`,
      kind: 'sofa',
      x: 17.0 - 0.04,
      z: 16.3 + localX,
      rotation: -PI / 2,
      height: 0.59,
    })
  }

  // --- Sofá do lounge (centro -13, 16.8, rotação PI) ----------------------
  for (const [i, localX] of [-0.72, 0.72].entries()) {
    seats.push({
      id: `lounge-sofa-${i + 1}`,
      kind: 'sofa',
      x: -13.0 - localX,
      z: 16.8 - 0.04,
      rotation: PI,
      height: 0.59,
    })
  }

  // --- Poltrona do lounge (-9.5, 15.8, rotação -PI/2) ---------------------
  seats.push({
    id: 'lounge-armchair',
    kind: 'chair',
    x: -9.5 - 0.05,
    z: 15.8,
    rotation: -PI / 2,
    height: 0.56,
  })

  return seats
}

export const SEATS: Seat[] = buildSeats()

const SEAT_BY_ID = new Map(SEATS.map((seat) => [seat.id, seat]))

export function findSeat(id: string | null | undefined): Seat | null {
  if (!id) return null
  return SEAT_BY_ID.get(id) ?? null
}

/** Altura (y) do grupo do avatar quando está sentado neste assento. */
export function seatRootY(seat: Seat): number {
  return seat.height + SEAT_HIP_PADDING - HIP_WORLD_HEIGHT
}

/**
 * Procura o assento livre mais próximo dentro do raio de interação.
 * `occupied` contém ids de assentos ocupados por outros jogadores.
 */
export function findNearestSeat(
  x: number,
  z: number,
  occupied: Set<string> = new Set(),
  maxDistance: number = SEAT_INTERACTION_RADIUS
): Seat | null {
  let best: Seat | null = null
  let bestDistance = maxDistance

  for (const seat of SEATS) {
    if (occupied.has(seat.id)) continue
    const distance = Math.hypot(seat.x - x, seat.z - z)
    if (distance <= bestDistance) {
      bestDistance = distance
      best = seat
    }
  }

  return best
}

/** Ids de assentos ocupados por outros jogadores (exceto o próprio). */
export function occupiedSeatIds(excludeSelf: boolean = true): Set<string> {
  const store = useGameStore.getState()
  const occupied = new Set<string>()
  for (const player of Object.values(store.players)) {
    if (!player.seatId) continue
    if (excludeSelf && player.id === store.selfId) continue
    occupied.add(player.seatId)
  }
  return occupied
}

function syncSeatToServer() {
  const store = useGameStore.getState()
  if (store.selfId) {
    store.applySeat(
      store.selfId,
      localState.seatId,
      localState.x,
      localState.z,
      localState.rotation
    )
  }
  sendSeat(
    localState.seatId,
    localState.x,
    localState.z,
    localState.rotation
  )
}

/** Senta o jogador local em um assento (posicionando e girando o avatar). */
export function sitOn(seat: Seat) {
  localState.target = null
  localState.seatId = seat.id
  localState.x = seat.x
  localState.z = seat.z
  localState.rotation = seat.rotation
  syncSeatToServer()
}

/** Levanta o jogador para um ponto caminhável em frente ao assento. */
export function standUp() {
  const seat = findSeat(localState.seatId)
  if (!seat) {
    localState.seatId = null
    return
  }

  const facingX = Math.sin(seat.rotation)
  const facingZ = Math.cos(seat.rotation)
  const standPoint =
    findWalkablePoint(seat.x + facingX * 0.9, seat.z + facingZ * 0.9) ??
    findWalkablePoint(seat.x, seat.z)

  localState.seatId = null
  if (standPoint) {
    localState.x = standPoint.x
    localState.z = standPoint.z
  }
  syncSeatToServer()
}

/**
 * Alterna sentar/levantar com a tecla F.
 * Se estiver perto de mais de um assento, escolhe o mais próximo e livre.
 */
export function toggleSeat() {
  if (localState.knocked) return

  if (localState.seatId) {
    standUp()
    return
  }

  const seat = findNearestSeat(
    localState.x,
    localState.z,
    occupiedSeatIds(true)
  )
  if (seat) sitOn(seat)
}
