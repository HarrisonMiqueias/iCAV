import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { COLORS } from '../game/world'

interface ConnectedRingProps {
  color?: string
}

/**
 * ============================================================================
 *  Anel brilhante de "conectado"
 * ============================================================================
 *  Renderizado no chão, sob o avatar, quando ele está próximo do jogador local
 *  ou compartilhando a mesma zona privada.
 *
 *  Composição:
 *   - disco central bem sutil;
 *   - anel fixo;
 *   - anel que expande e desaparece (pulso), animado no useFrame.
 * ============================================================================
 */
export function ConnectedRing({ color = COLORS.connected }: ConnectedRingProps) {
  const pulseRef = useRef<THREE.Mesh>(null!)
  const pulseMaterialRef = useRef<THREE.MeshBasicMaterial>(null!)

  useFrame((state) => {
    const duration = 1.8
    const t = (state.clock.elapsedTime % duration) / duration

    if (pulseRef.current) {
      pulseRef.current.scale.setScalar(1 + t * 0.6)
    }
    if (pulseMaterialRef.current) {
      pulseMaterialRef.current.opacity = 0.5 * (1 - t)
    }
  })

  return (
    <group position={[0, 0.028, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      {/* Halo interno */}
      <mesh>
        <circleGeometry args={[0.52, 40]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.12}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Anel fixo */}
      <mesh>
        <ringGeometry args={[0.5, 0.62, 48]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.9}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Anel pulsante */}
      <mesh ref={pulseRef}>
        <ringGeometry args={[0.52, 0.6, 48]} />
        <meshBasicMaterial
          ref={pulseMaterialRef}
          color={color}
          transparent
          opacity={0.45}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  )
}
