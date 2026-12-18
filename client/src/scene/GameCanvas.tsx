import { Suspense, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { COLORS } from '../game/world'
import { CameraRig } from './CameraRig'
import { Decor } from './Decor'
import { FollowCamera } from './FollowCamera'
import { Ground } from './Ground'
import { Players } from './Players'
import { Poops } from './Poops'
import { Walls } from './Walls'

/**
 * Atualiza o shadow map a ~8 Hz em vez de 60 Hz. O cenário é quase estático;
 * só os avatares mudam de posição, então esse atraso é imperceptível e corta
 * boa parte do custo de renderização por frame.
 */
function ShadowScheduler() {
  const gl = useThree((state) => state.gl)
  const elapsed = useRef(0)

  useFrame((_, delta) => {
    elapsed.current += Math.min(delta, 0.1)
    if (elapsed.current < 0.12) return
    elapsed.current = 0
    gl.shadowMap.needsUpdate = true
  })

  return null
}

/**
 * ============================================================================
 *  Canvas 3D
 * ============================================================================
 *  - Câmera ortográfica posicionada em (18, 18, 18) → ângulo isométrico fixo.
 *  - OrbitControls permite só zoom (sem girar/pan): o piso fica parado.
 *  - FollowCamera desliza a câmera junto com o jogador local.
 *  - O piso registra cliques para movimentação.
 * ============================================================================
 */
export function GameCanvas() {
  return (
    <Canvas
      shadows="percentage"
      orthographic
      camera={{
        position: [18, 18, 18],
        zoom: 40,
        near: 0.1,
        far: 220,
      }}
      dpr={[1, 1.25]}
      gl={{
        antialias: false,
        // O fundo do canvas é transparente para o degradê quente do CSS
        // aparecer atrás da cena.
        alpha: true,
        powerPreference: 'high-performance',
        // Expoe um pouco menos a cena para as cores não ficarem lavadas.
        toneMappingExposure: 0.92,
      }}
      onCreated={({ gl }) => {
        // Sombras controladas manualmente pelo ShadowScheduler.
        gl.shadowMap.autoUpdate = false
        gl.shadowMap.needsUpdate = true
      }}
      className="absolute inset-0"
    >
      <fog attach="fog" args={[COLORS.background, 90, 180]} />

      <CameraRig />
      <FollowCamera />

      {/* ------------------------------------------------------------------ */}
      {/* Iluminação                                                          */}
      {/* ------------------------------------------------------------------ */}
      <hemisphereLight args={['#ffeed6', '#9c7a52', 0.78]} />
      <ambientLight intensity={0.3} />

      <directionalLight
        position={[12, 18, 10]}
        intensity={1.35}
        color="#fff0d4"
        castShadow
        shadow-mapSize={[512, 512]}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-near={1}
        shadow-camera-far={90}
        shadow-bias={-0.00035}
      />
      <directionalLight position={[-12, 10, -8]} intensity={0.28} color="#ffcf9f" />

      {/* Luz quente na área do café (acompanha o novo centro da zona) */}
      <pointLight
        position={[12.5, 3.4, 12.5]}
        intensity={10}
        distance={24}
        decay={2}
        color="#ffab5e"
      />

      {/* Luz lilás suave na sala de reunião, para diferenciar as zonas */}
      <pointLight
        position={[-12.5, 3, -12.5]}
        intensity={6.5}
        distance={20}
        decay={2}
        color="#b8a2e8"
      />

      {/* Luz neutra no escritório aberto (canto nordeste) */}
      <pointLight
        position={[12.5, 2.8, -12.5]}
        intensity={3.5}
        distance={16}
        decay={2}
        color="#dce6ff"
      />

      <Suspense fallback={null}>
        <Ground />
        <Walls />
        <Decor />
        <Poops />
        <Players />
      </Suspense>

      <ShadowScheduler />

      <OrbitControls
        makeDefault
        target={[0, 0, 0]}
        enablePan={false}
        enableRotate={false}
        enableDamping
        dampingFactor={0.08}
        zoomSpeed={0.8}
        minZoom={10}
        maxZoom={85}
      />
    </Canvas>
  )
}
