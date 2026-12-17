import { useEffect, useMemo } from 'react'
import { useGameStore } from '../store'
import type { Poop } from '../types'

/** Gira levemente cada bolo de forma determinística (varia a silhueta). */
function turnFor(id: string) {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  }
  return (hash % 628) / 100
}

function PoopPile({ poop }: { poop: Poop }) {
  const turn = useMemo(() => turnFor(poop.id), [poop.id])

  return (
    <group position={[poop.x, 0.01, poop.z]} rotation={[0, turn, 0]}>
      {/* Base */}
      <mesh position={[0, 0.13, 0]} scale={[0.36, 0.16, 0.31]} castShadow receiveShadow>
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial color="#5c3819" roughness={0.92} />
      </mesh>
      {/* Camada do meio */}
      <mesh position={[0.01, 0.25, 0.01]} scale={[0.27, 0.15, 0.23]} castShadow>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color="#6b4423" roughness={0.9} />
      </mesh>
      {/* Topo */}
      <mesh position={[0.02, 0.36, 0.01]} scale={[0.18, 0.13, 0.16]} castShadow>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color="#754b27" roughness={0.88} />
      </mesh>
      {/* Pontinha torcida */}
      <mesh
        position={[0.03, 0.48, 0.02]}
        rotation={[0, 0, -0.45]}
        castShadow
      >
        <coneGeometry args={[0.08, 0.18, 12]} />
        <meshStandardMaterial color="#7f532c" roughness={0.88} />
      </mesh>
    </group>
  )
}

/**
 * Bolos deixados no chão com Shift + Y. Cada um some após 20 segundos
 * (o servidor também avisa quando remove, e aqui há uma limpeza local de
 * segurança baseada em `expiresAt`).
 */
export function Poops() {
  const poops = useGameStore((state) => state.poops)

  useEffect(() => {
    const id = window.setInterval(() => {
      useGameStore.getState().prunePoops(Date.now())
    }, 500)
    return () => window.clearInterval(id)
  }, [])

  if (poops.length === 0) return null

  return (
    <>
      {poops.map((poop) => (
        <PoopPile key={poop.id} poop={poop} />
      ))}
    </>
  )
}
