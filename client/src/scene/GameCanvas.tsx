import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { COLORS } from '../game/world'
import { CameraRig } from './CameraRig'
import { Decor } from './Decor'
import { Ground } from './Ground'
import { Players } from './Players'
import { Walls } from './Walls'

/**
 * ============================================================================
 *  Canvas 3D
 * ============================================================================
 * - Câmera ortográfica posicionada em (18, 18, 18) → ângulo isométrico.
 *  - OrbitControls permite girar/zoom, mas não transladar (pan).
 *  - O piso registra cliques para movimentação.
 * ============================================================================
 */
export function GameCanvas() {
  return (
    <Canvas
      shadows
      orthographic
      camera={{
        position: [18, 18, 18],
        zoom: 40,
        near: 0.1,
        far: 220,
      }}
      dpr={[1, 1.75]}
      gl={{
        antialias: true,
        // O fundo do canvas é transparente para o degradê quente do CSS
        // aparecer atrás da cena.
        alpha: true,
        powerPreference: 'high-performance',
        // Expoe um pouco menos a cena para as cores não ficarem lavadas.
        toneMappingExposure: 0.92,
      }}
      className="absolute inset-0"
    >
      <fog attach="fog" args={[COLORS.background, 58, 140]} />

      <CameraRig />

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
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={15}
        shadow-camera-bottom={-15}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-bias={-0.00035}
      />
      <directionalLight position={[-12, 10, -8]} intensity={0.28} color="#ffcf9f" />

      {/* Luz quente na área do café */}
      <pointLight
        position={[5.5, 3.2, 5.5]}
        intensity={6.5}
        distance={13}
        decay={2}
        color="#ffab5e"
      />

      {/* Luz lilás suave na sala de reunião, para diferenciar as zonas */}
      <pointLight
        position={[-5.5, 3, -5.5]}
        intensity={3.5}
        distance={10}
        decay={2}
        color="#b8a2e8"
      />

      <Suspense fallback={null}>
        <Ground />
        <Walls />
        <Decor />
        <Players />
      </Suspense>

      <OrbitControls
        makeDefault
        target={[0, 0, 0]}
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.55}
        zoomSpeed={0.8}
        minPolarAngle={0.72}
        maxPolarAngle={1.15}
        minZoom={22}
        maxZoom={85}
      />
    </Canvas>
  )
}
