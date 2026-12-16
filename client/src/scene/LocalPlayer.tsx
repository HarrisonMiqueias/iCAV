import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { moveWithCollision } from '../game/collision'
import { localState } from '../game/localState'
import { findSeat, seatRootY, standUp } from '../game/seating'
import { COLORS, PLAYER_SCALE, PLAYER_SPEED } from '../game/world'
import { useKeyboard } from '../hooks/useKeyboard'
import { sendMove } from '../socket'
import { useGameStore } from '../store'
import { ConnectedRing } from './ConnectedRing'
import { NameTag } from './NameTag'
import { PlayerModel } from './PlayerModel'

const UP = new THREE.Vector3(0, 1, 0)

/**
 * ============================================================================
 *  Jogador local
 * ============================================================================
 *  - Lê o teclado (WASD/setas) e o destino de clique.
 *  - Movimento relativo à câmera: W sempre "sobe" na tela, mesmo com o
 *    ângulo isométrico fixo.
 *  - Aplica colisão com paredes deslizando pelos eixos.
 *  - Rotaciona suavemente para a direção do movimento.
 *  - Envia posição/rotação ao servidor ~15x por segundo.
 * ============================================================================
 */
export function LocalPlayer({ id }: { id: string }) {
  const player = useGameStore((state) => state.players[id])
  const isConnected = useGameStore((state) => state.connections.length > 0)

  const keys = useKeyboard()
  const camera = useThree((state) => state.camera)

  const groupRef = useRef<THREE.Group>(null!)
  const markerRef = useRef<THREE.Mesh>(null!)
  const speedRef = useRef(0)
  const renderY = useRef(0)

  // Temporizadores auxiliares
  const sendTimer = useRef(0)
  const stuckTimer = useRef(0)
  const lastSent = useRef({
    x: localState.x,
    z: localState.z,
    rotation: localState.rotation,
  })

  // Vetores reaproveitados (evita alocação a cada frame)
  const forward = useMemo(() => new THREE.Vector3(), [])
  const rightDir = useMemo(() => new THREE.Vector3(), [])

  useFrame((state, delta) => {
    // Limita o delta para evitar "saltos" após perda de foco/aba em background.
    const dt = Math.min(delta, 0.05)

    // ---------------------------------------------------------------------
    // 1) Direções relativas à câmera (projetadas no plano XZ)
    // ---------------------------------------------------------------------
    camera.getWorldDirection(forward)
    forward.y = 0
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1)
    forward.normalize()

    // right = forward × up  (aponta para a direita da tela)
    rightDir.crossVectors(forward, UP).normalize()

    // ---------------------------------------------------------------------
    // 2) Entrada do teclado
    // ---------------------------------------------------------------------
    let inputX = 0
    let inputZ = 0

    if (keys.current.has('KeyW') || keys.current.has('ArrowUp')) {
      inputX += forward.x
      inputZ += forward.z
    }
    if (keys.current.has('KeyS') || keys.current.has('ArrowDown')) {
      inputX -= forward.x
      inputZ -= forward.z
    }
    if (keys.current.has('KeyD') || keys.current.has('ArrowRight')) {
      inputX += rightDir.x
      inputZ += rightDir.z
    }
    if (keys.current.has('KeyA') || keys.current.has('ArrowLeft')) {
      inputX -= rightDir.x
      inputZ -= rightDir.z
    }

    // Caído ou agachado: ignora teclado e clique por um instante.
    const frozen = localState.knocked || localState.pooping
    if (frozen) {
      inputX = 0
      inputZ = 0
      localState.target = null
    }

    const hasInput = !frozen && (inputX !== 0 || inputZ !== 0)

    // Qualquer tentativa de andar (teclado ou duplo clique) levanta o jogador.
    if (!frozen && localState.seatId && (hasInput || localState.target)) {
      standUp()
    }

    // ---------------------------------------------------------------------
    // 3) Escolhe a direção: teclado tem prioridade sobre o clique
    // ---------------------------------------------------------------------
    let dirX = 0
    let dirZ = 0
    let moving = false

    if (hasInput) {
      localState.target = null
      const length = Math.hypot(inputX, inputZ) || 1
      dirX = inputX / length
      dirZ = inputZ / length
      moving = true
    } else if (localState.target) {
      const dx = localState.target.x - localState.x
      const dz = localState.target.z - localState.z
      const distance = Math.hypot(dx, dz)

      if (distance > 0.08) {
        dirX = dx / distance
        dirZ = dz / distance
        moving = true
      } else {
        localState.target = null
      }
    }

    // ---------------------------------------------------------------------
    // 4) Movimento + colisão
    // ---------------------------------------------------------------------
    let movedDistance = 0

    if (moving) {
      const step = PLAYER_SPEED * dt
      const result = moveWithCollision(
        localState.x,
        localState.z,
        dirX * step,
        dirZ * step
      )

      movedDistance = Math.hypot(result.movedX, result.movedZ)
      localState.x = result.x
      localState.z = result.z

      // Rotação suave usando o menor arco entre os ângulos.
      const targetYaw = Math.atan2(dirX, dirZ)
      const diff = Math.atan2(
        Math.sin(targetYaw - localState.rotation),
        Math.cos(targetYaw - localState.rotation)
      )
      localState.rotation += diff * Math.min(1, dt * 14)

      // 0..1 para a animação de caminhada
      speedRef.current = Math.min(1, movedDistance / Math.max(step, 1e-4))
    } else {
      speedRef.current = 0
    }

    // Se o clique levou a um ponto inalcançável (parede/balcão), desiste.
    if (localState.target && moving && movedDistance < 0.002) {
      stuckTimer.current += dt
      if (stuckTimer.current > 0.35) {
        localState.target = null
        stuckTimer.current = 0
      }
    } else {
      stuckTimer.current = 0
    }

    // ---------------------------------------------------------------------
    // 5) Aplica transformações no grupo 3D
    // ---------------------------------------------------------------------
    const seat = localState.knocked ? null : findSeat(localState.seatId)
    const targetY = seat ? seatRootY(seat) : 0
    renderY.current += (targetY - renderY.current) * Math.min(1, dt * 14)

    if (groupRef.current) {
      groupRef.current.position.set(localState.x, renderY.current, localState.z)
      groupRef.current.rotation.y = localState.rotation
    }

    // Marcador do destino de clique (pulsando)
    if (markerRef.current) {
      const target = localState.target
      markerRef.current.visible = Boolean(target)
      if (target) {
        markerRef.current.position.set(target.x, 0.035, target.z)
        const scale =
          1 + Math.sin(state.clock.elapsedTime * 5) * 0.12
        markerRef.current.scale.setScalar(scale)
      }
    }

    // ---------------------------------------------------------------------
    // 6) Sincronização com o servidor (~15 Hz, só quando algo muda)
    // ---------------------------------------------------------------------
    sendTimer.current += dt
    if (sendTimer.current >= 1 / 15) {
      sendTimer.current = 0
      const last = lastSent.current
      const changed =
        Math.abs(localState.x - last.x) > 0.001 ||
        Math.abs(localState.z - last.z) > 0.001 ||
        Math.abs(localState.rotation - last.rotation) > 0.002

      if (changed) {
        lastSent.current = {
          x: localState.x,
          z: localState.z,
          rotation: localState.rotation,
        }
        sendMove(localState.x, localState.z, localState.rotation)
      }
    }
  })

  if (!player) return null

  return (
    <>
      <group
        ref={groupRef}
        position={[localState.x, renderY.current, localState.z]}
        rotation={[0, localState.rotation, 0]}
        scale={PLAYER_SCALE}
      >
        <PlayerModel
          color={player.color}
          speedRef={speedRef}
          seed={id}
          gender={player.gender}
          seated={Boolean(player.seatId) && !player.knocked}
          waving={Boolean(player.waving)}
          punching={Boolean(player.punching)}
          pooping={Boolean(player.pooping)}
          knocked={Boolean(player.knocked)}
        />
        <NameTag
          name={player.name}
          color={player.color}
          micOn={player.micOn}
          camOn={player.camOn}
          isSelf
        />
        {isConnected && <ConnectedRing color={COLORS.connected} />}
      </group>

      {/* Marcador do clique no chão */}
      <mesh
        ref={markerRef}
        position={[0, 0.035, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
      >
        <ringGeometry args={[0.16, 0.26, 32]} />
        <meshBasicMaterial
          color="#67e8f9"
          transparent
          opacity={0.9}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </>
  )
}
