import { useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { Edges } from '@react-three/drei'
import * as THREE from 'three'

interface PlayerModelProps {
  /** Cor base do avatar (vem do servidor). */
  color: string
  /**
   * Velocidade normalizada (0 a 1) atualizada pelo componente pai.
   * Usada para animar braços/pernas sem re-renderizar o React.
   */
  speedRef: MutableRefObject<number>
}

/**
 * ============================================================================
 *  Avatar "blocky" (cabeça, tronco, braços e pernas)
 * ============================================================================
 *  Construído apenas com cubos para manter o estilo low-poly/isométrico.
 *  O modelo olha para +Z quando rotation.y = 0.
 *
 *  A animação de caminhada lê `speedRef` dentro do useFrame: nenhum estado
 *  React é alterado a 60 FPS.
 * ============================================================================
 */
export function PlayerModel({ color, speedRef }: PlayerModelProps) {
  // Referências das partes animadas
  const bodyRef = useRef<THREE.Group>(null!)
  const leftArmRef = useRef<THREE.Group>(null!)
  const rightArmRef = useRef<THREE.Group>(null!)
  const leftLegRef = useRef<THREE.Group>(null!)
  const rightLegRef = useRef<THREE.Group>(null!)

  // Fase/amplitude da caminhada (mutáveis, sem re-render)
  const phase = useRef(0)
  const amplitude = useRef(0)

  // Cores derivadas: cabeça mais clara, membros mais escuros.
  const palette = useMemo(() => {
    const base = new THREE.Color(color)
    const light = base.clone().offsetHSL(0, -0.04, 0.12)
    const dark = base.clone().offsetHSL(0, 0.03, -0.1)
    // Contorno quente (marrom derivado da própria cor) em vez de quase preto.
    const outline = base.clone().offsetHSL(0, 0.08, -0.3)
    return {
      base: `#${base.getHexString()}`,
      light: `#${light.getHexString()}`,
      dark: `#${dark.getHexString()}`,
      outline: `#${outline.getHexString()}`,
    }
  }, [color])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const speed = speedRef.current

    // Amplitude suavizada (para de andar sem "cortar" o movimento)
    const targetAmplitude = speed > 0.06 ? 1 : 0
    amplitude.current +=
      (targetAmplitude - amplitude.current) * Math.min(1, dt * 12)

    phase.current += dt * (5 + speed * 10)

    const swing = Math.sin(phase.current) * 0.62 * amplitude.current

    // Braços e pernas alternados
    if (leftArmRef.current) leftArmRef.current.rotation.x = swing
    if (rightArmRef.current) rightArmRef.current.rotation.x = -swing
    if (leftLegRef.current) leftLegRef.current.rotation.x = -swing
    if (rightLegRef.current) rightLegRef.current.rotation.x = swing

    if (bodyRef.current) {
      // Pequeno "quique" ao caminhar
      const bob = Math.abs(Math.sin(phase.current)) * 0.035 * amplitude.current
      bodyRef.current.position.y = bob

      // Respiração sutil quando parado
      const breathing =
        1 + Math.sin(state.clock.elapsedTime * 1.8) * 0.006 * (1 - amplitude.current)
      bodyRef.current.scale.y = breathing
    }
  })

  return (
    <group ref={bodyRef} name="avatar">
      {/* ---------------------------------------------------------------- */}
      {/* Pernas (pivôs nos quadris)                                        */}
      {/* ---------------------------------------------------------------- */}
      <group ref={leftLegRef} position={[-0.15, 0.5, 0]}>
        <mesh position={[0, -0.25, 0]} castShadow>
          <boxGeometry args={[0.19, 0.5, 0.24]} />
          <meshStandardMaterial color={palette.dark} roughness={0.75} />
          <Edges color={palette.outline} threshold={15} />
        </mesh>
      </group>

      <group ref={rightLegRef} position={[0.15, 0.5, 0]}>
        <mesh position={[0, -0.25, 0]} castShadow>
          <boxGeometry args={[0.19, 0.5, 0.24]} />
          <meshStandardMaterial color={palette.dark} roughness={0.75} />
          <Edges color={palette.outline} threshold={15} />
        </mesh>
      </group>

      {/* ---------------------------------------------------------------- */}
      {/* Tronco                                                            */}
      {/* ---------------------------------------------------------------- */}
      <mesh position={[0, 0.775, 0]} castShadow>
        <boxGeometry args={[0.56, 0.55, 0.34]} />
        <meshStandardMaterial color={palette.base} roughness={0.55} metalness={0.05} />
        <Edges color={palette.outline} threshold={20} />
      </mesh>

      {/* Faixa/badge no peito */}
      <mesh position={[0, 0.9, 0.176]}>
        <boxGeometry args={[0.26, 0.09, 0.02]} />
        <meshStandardMaterial
          color={palette.light}
          emissive={palette.light}
          emissiveIntensity={0.12}
          roughness={0.45}
        />
      </mesh>

      {/* Pescoço (separa visualmente cabeça e tronco) */}
      <mesh position={[0, 1.06, 0]}>
        <boxGeometry args={[0.18, 0.08, 0.18]} />
        <meshStandardMaterial color={palette.dark} roughness={0.8} />
      </mesh>

      {/* ---------------------------------------------------------------- */}
      {/* Braços (pivôs nos ombros)                                         */}
      {/* ---------------------------------------------------------------- */}
      <group ref={leftArmRef} position={[-0.375, 1, 0]}>
        <mesh position={[0, -0.22, 0]} castShadow>
          <boxGeometry args={[0.15, 0.44, 0.2]} />
          <meshStandardMaterial color={palette.dark} roughness={0.7} />
          <Edges color={palette.outline} threshold={15} />
        </mesh>
      </group>

      <group ref={rightArmRef} position={[0.375, 1, 0]}>
        <mesh position={[0, -0.22, 0]} castShadow>
          <boxGeometry args={[0.15, 0.44, 0.2]} />
          <meshStandardMaterial color={palette.dark} roughness={0.7} />
          <Edges color={palette.outline} threshold={15} />
        </mesh>
      </group>

      {/* ---------------------------------------------------------------- */}
      {/* Cabeça + rosto                                                    */}
      {/* ---------------------------------------------------------------- */}
      <mesh position={[0, 1.3, 0]} castShadow>
        <boxGeometry args={[0.42, 0.42, 0.42]} />
        <meshStandardMaterial color={palette.light} roughness={0.5} />
        <Edges color={palette.outline} threshold={20} />
      </mesh>

      {/* Olhos escuros e quentes */}
      <mesh position={[-0.085, 1.34, 0.211]}>
        <boxGeometry args={[0.065, 0.07, 0.02]} />
        <meshStandardMaterial color="#3b2f2a" roughness={0.35} />
      </mesh>
      {/* Brilho nos olhos para dar vida ao avatar */}
      <mesh position={[-0.095, 1.355, 0.222]}>
        <boxGeometry args={[0.02, 0.022, 0.01]} />
        <meshBasicMaterial color="#fffaf2" />
      </mesh>
      <mesh position={[0.085, 1.34, 0.211]}>
        <boxGeometry args={[0.065, 0.07, 0.02]} />
        <meshStandardMaterial color="#3b2f2a" roughness={0.35} />
      </mesh>
      {/* Brilho nos olhos para dar vida ao avatar */}
      <mesh position={[0.095, 1.355, 0.222]}>
        <boxGeometry args={[0.02, 0.022, 0.01]} />
        <meshBasicMaterial color="#fffaf2" />
      </mesh>

      {/* "Nariz", para deixar claro para onde o avatar olha */}
      <mesh position={[0, 1.24, 0.225]}>
        <boxGeometry args={[0.1, 0.055, 0.05]} />
        <meshStandardMaterial color={palette.dark} roughness={0.8} />
      </mesh>
    </group>
  )
}
