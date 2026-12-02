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
      }}
      className="absolute inset-0"
    >
      <fog attach="fog" args={[COLORS.background, 65, 150]} />

      <CameraRig />

      {/* ------------------------------------------------------------------ */}
      {/* Iluminação                                                          */}
      {/* ------------------------------------------------------------------ */}
      <hemisphereLight args={['#fff4e2', '#c9a87c', 0.9]} />
      <ambientLight intensity={0.4} />

      <directionalLight
        position={[12, 18, 10]}
        intensity={1.45}
        color="#fff2dc"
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
      <directionalLight position={[-12, 10, -8]} intensity={0.35} color="#ffd9b8" />

      {/* Luz quente na área do café */}
      <pointLight
        position={[5.5, 3.2, 5.5]}
        intensity={7}
        distance={13}
        decay={2}
        color="#ffb266"
      />

      {/* Luz lilás suave na sala de reunião, para diferenciar as zonas */}
      <pointLight
        position={[-5.5, 3, -5.5]}
        intensity={4}
        distance={10}
        decay={2}
        color="#c7b6f2"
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
