import { FLOOR_HALF, PLAYER_RADIUS, WALLS } from './world'

/**
 * ============================================================================
 *  Colisão simples (círculo x retângulos alinhados aos eixos / AABB)
 * ============================================================================
 *  Para o MVP não usamos biblioteca de física: o avatar é tratado como um
 *  círculo de raio PLAYER_RADIUS e cada parede é um retângulo. A resolução é
 *  feita separando o movimento em X e Z ("sliding"), o que permite deslizar
 *  ao longo das paredes em vez de travar.
 * ============================================================================
 */

/** Verifica se um círculo de raio `radius` em (x, z) colide com algo. */
export function isBlocked(
  x: number,
  z: number,
  radius: number = PLAYER_RADIUS
): boolean {
  // Limite do piso
  const limit = FLOOR_HALF - radius
  if (x < -limit || x > limit || z < -limit || z > limit) return true

  // Paredes: compara o centro do círculo com o AABB "inflado" pelo raio.
  for (const wall of WALLS) {
    const halfW = wall.width / 2 + radius
    const halfD = wall.depth / 2 + radius
    if (
      Math.abs(x - wall.x) < halfW &&
      Math.abs(z - wall.z) < halfD
    ) {
      return true
    }
  }

  return false
}

export interface MoveResult {
  x: number
  z: number
  /** Deslocamento real efetivado em cada eixo (após colisão). */
  movedX: number
  movedZ: number
}

/**
 * Tenta mover de (x, z) em (dx, dz) resolvendo colisão eixo a eixo.
 * Se o eixo X estiver bloqueado, o Z ainda pode andar (e vice-versa),
 * produzindo o efeito de "deslizar" pela parede.
 */
export function moveWithCollision(
  x: number,
  z: number,
  dx: number,
  dz: number,
  radius: number = PLAYER_RADIUS
): MoveResult {
  let nextX = x
  let nextZ = z

  if (dx !== 0 && !isBlocked(x + dx, z, radius)) {
    nextX = x + dx
  }
  if (dz !== 0 && !isBlocked(nextX, z + dz, radius)) {
    nextZ = z + dz
  }

  return {
    x: nextX,
    z: nextZ,
    movedX: nextX - x,
    movedZ: nextZ - z,
  }
}

/**
 * Encontra o ponto caminhável mais próximo de um clique.
 * Se o jogador clicar em cima de uma parede/balcão, procuramos em anéis
 * concêntricos o primeiro ponto livre. Retorna null se não achar nada
 * (improvável dentro do piso).
 */
export function findWalkablePoint(
  x: number,
  z: number,
  radius: number = PLAYER_RADIUS
): { x: number; z: number } | null {
  const clamp = (v: number) => Math.max(-FLOOR_HALF + radius, Math.min(FLOOR_HALF - radius, v))
  const startX = clamp(x)
  const startZ = clamp(z)

  if (!isBlocked(startX, startZ, radius)) {
    return { x: startX, z: startZ }
  }

  const STEPS = 24
  for (let ring = 0.4; ring <= 3.6; ring += 0.4) {
    for (let i = 0; i < STEPS; i++) {
      const angle = (i / STEPS) * Math.PI * 2
      const px = clamp(startX + Math.cos(angle) * ring)
      const pz = clamp(startZ + Math.sin(angle) * ring)
      if (!isBlocked(px, pz, radius)) {
        return { x: px, z: pz }
      }
    }
  }

  return null
}
