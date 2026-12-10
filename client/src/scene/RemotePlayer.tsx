import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { COLORS, PLAYER_SCALE, PLAYER_SPEED } from '../game/world'
import { useGameStore } from '../store'
import { ConnectedRing } from './ConnectedRing'
import { NameTag } from './NameTag'
import { PlayerModel } from './PlayerModel'
import { RemoteVideoBubble } from './RemoteVideoBubble'

/**
 * ============================================================================
 *  Jogador remoto
 * ============================================================================
 *  As posições chegam do servidor ~15x por segundo. Para não ficar "tremido",
 *  interpolamos a posição atual em direção à posição alvo a cada frame
 *  (interpolação exponencial, independente do framerate).
 * ============================================================================
 */
export function RemotePlayer({ id }: { id: string }) {
  // Assina somente este jogador: os outros avatares não re-renderizam.
  const player = useGameStore((state) => state.players[id])
  const isConnected = useGameStore((state) =>
    state.connections.some((connection) => connection.id === id)
  )

  const groupRef = useRef<THREE.Group>(null!)
  const speedRef = useRef(0)

  // Posição/rotação renderizadas (interpoladas)
  const position = useRef(
    new THREE.Vector3(player?.x ?? 0, 0, player?.z ?? 0)
  )
  const rotation = useRef(player?.rotation ?? 0)

  useFrame((_, delta) => {
    if (!player || !groupRef.current) return

    const dt = Math.min(delta, 0.05)

    // Fator de interpolação: 1 - e^(-k*dt) → suave e estável.
    const smoothing = 1 - Math.exp(-11 * dt)

    const dx = player.x - position.current.x
    const dz = player.z - position.current.z
    const distance = Math.hypot(dx, dz)

    if (distance > 8) {
      // Salto grande (entrou agora / reconectou): teleporta.
      position.current.set(player.x, 0, player.z)
    } else {
      position.current.x += dx * smoothing
      position.current.z += dz * smoothing
    }

    // Velocidade percebida → animação de caminhada
    if (dt > 0) {
      speedRef.current = Math.min(1, distance / dt / PLAYER_SPEED)
    }

    // Rotação suave pelo menor arco
    const targetRotation = player.rotation
    const rotationDiff = Math.atan2(
      Math.sin(targetRotation - rotation.current),
      Math.cos(targetRotation - rotation.current)
    )
    rotation.current += rotationDiff * Math.min(1, dt * 12)

    groupRef.current.position.copy(position.current)
    groupRef.current.rotation.y = rotation.current
  })

  if (!player) return null

  return (
    <group
      ref={groupRef}
      position={[position.current.x, 0, position.current.z]}
      rotation={[0, rotation.current, 0]}
      scale={PLAYER_SCALE}
    >
      <PlayerModel color={player.color} speedRef={speedRef} seed={id} />
      <NameTag
        name={player.name}
        color={player.color}
        micOn={player.micOn}
        camOn={player.camOn}
      />
      <RemoteVideoBubble
        id={player.id}
        color={player.color}
        camOn={player.camOn}
        screenOn={player.screenOn ?? false}
        isConnected={isConnected}
      />
      {isConnected && <ConnectedRing color={COLORS.connected} />}
    </group>
  )
}
