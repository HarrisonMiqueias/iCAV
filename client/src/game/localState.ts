/**
 * ============================================================================
 *  Estado "vivo" do jogador local
 * ============================================================================
 *  A posição do jogador local muda 60x por segundo (useFrame). Se ela ficasse
 *  no store do React, a cena inteira re-renderizaria a cada frame.
 *
 *  Por isso mantemos um objeto mutável fora do React. A UI (que precisa da
 *  posição para calcular proximidade) lê este objeto a cada 200 ms, em vez de
 *  assinar cada frame.
 * ============================================================================
 */

export interface Point2D {
  x: number
  z: number
}

export const localState = {
  x: 0,
  z: 0,
  /** Rotação atual (radianos). O modelo olha para +Z quando rotação = 0. */
  rotation: 0,
  /** Destino de clique no chão, se houver. */
  target: null as Point2D | null,
  /** Assento ocupado pelo jogador local (null quando está em pé). */
  seatId: null as string | null,
  /** true enquanto o jogador local está caído após uma pancada. */
  knocked: false,
  /** true enquanto o jogador local está agachado (tecla Y). */
  pooping: false,
}

/** Reposiciona o jogador local (usado no spawn/teleporte vindo do servidor). */
export function teleportLocal(x: number, z: number, rotation: number) {
  localState.x = x
  localState.z = z
  localState.rotation = rotation
  localState.target = null
  localState.seatId = null
  localState.knocked = false
  localState.pooping = false
}
