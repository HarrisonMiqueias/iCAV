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
        alpha: false,
        powerPreference: 'high-performance',
      }}
      className="absolute inset-0"
    >
      <color attach="background" args={[COLORS.background]} />
      <fog attach="fog" args={[COLORS.background, 48, 105]} />

      <CameraRig />

      {/* ------------------------------------------------------------------ */}
      {/* Iluminação                                                          */}
      {/* ------------------------------------------------------------------ */}
      <hemisphereLight args={['#9ecbff', '#0a0f18', 0.75]} />
      <ambientLight intensity={0.3} />

      <directionalLight
        position={[12, 18, 10]}
        intensity={1.65}
        color="#eaf2ff"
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
      <directionalLight position={[-12, 10, -8]} intensity={0.4} color="#8fa6ff" />

      {/* Luz de preenchimento quente na área do café */}
      <pointLight
        position={[5.5, 3.2, 5.5]}
        intensity={10}
        distance={14}
        decay={2}
        color="#fbbf24"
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
