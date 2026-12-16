import { useEffect } from 'react'
import { localState } from '../game/localState'
import { findNearestSeat, occupiedSeatIds } from '../game/seating'
import { PROXIMITY_RADIUS, zoneAt } from '../game/world'
import { useGameStore } from '../store'
import type { Connection } from '../types'

/**
 * ============================================================================
 *  Proximidade (define quem você escuta)
 * ============================================================================
 *  A cada 200 ms:
 *   1. descobre em qual zona privada o jogador local está;
 *   2. para cada outro jogador, calcula a distância;
 *   3. considera "conectado" se estiver dentro do raio OU na mesma zona;
 *   4. publica o resultado no store (a UI e os anéis 3D reagem).
 *
 *  O cálculo é feito no cliente porque é aqui que temos a posição mais
 *  atualizada/suavizada do jogador local.
 * ============================================================================
 */
export function useProximity() {
  useEffect(() => {
    let lastSignature = ''

    const tick = () => {
      const state = useGameStore.getState()
      if (!state.selfId) return

      const currentZone = zoneAt(localState.x, localState.z)
      state.setSelfZone(currentZone)

      // Assento livre mais próximo (alimenta a dica "F para sentar").
      const nearbySeat = localState.seatId
        ? null
        : findNearestSeat(localState.x, localState.z, occupiedSeatIds(true))
      state.setNearSeat(nearbySeat?.id ?? null)

      const connections: Connection[] = []

      for (const player of Object.values(state.players)) {
        if (player.id === state.selfId) continue

        const distance = Math.hypot(
          player.x - localState.x,
          player.z - localState.z
        )

        if (distance <= PROXIMITY_RADIUS) {
          connections.push({
            id: player.id,
            name: player.name,
            reason: 'near',
            detail: `${distance.toFixed(1).replace('.', ',')} m`,
          })
          continue
        }

        // Mesma zona privada (mesmo que estejam longe dentro dela).
        const otherZone = zoneAt(player.x, player.z)
        if (currentZone && otherZone?.id === currentZone.id) {
          connections.push({
            id: player.id,
            name: player.name,
            reason: 'zone',
            detail: currentZone.name,
          })
        }
      }

      // Ordena por distância aproximada apenas para manter a lista estável.
      connections.sort((a, b) => a.name.localeCompare(b.name))

      const signature = connections
        .map((c) => `${c.id}:${c.reason}:${c.detail}`)
        .sort()
        .join('|')

      if (signature !== lastSignature) {
        lastSignature = signature
        state.setConnections(connections)
      }
    }

    tick()
    const intervalId = window.setInterval(tick, 200)

    return () => window.clearInterval(intervalId)
  }, [])
}
