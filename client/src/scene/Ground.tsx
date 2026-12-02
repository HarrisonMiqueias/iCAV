import { Html } from '@react-three/drei'
import { Edges } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { findWalkablePoint } from '../game/collision'
import { localState } from '../game/localState'
import { COLORS, FLOOR_SIZE, ZONES } from '../game/world'
import type { Zone } from '../types'

/**
 * Registra o clique no piso como destino de caminhada.
 * `event.delta` é a distância (em pixels) que o ponteiro andou entre o
 * pointerdown e o pointerup. Usamos isso para diferenciar clique de
 * arrasto do OrbitControls (girar a câmera não move o personagem).
 */
function handleFloorClick(event: ThreeEvent<MouseEvent>) {
  if (event.delta > 6) return
  const point = findWalkablePoint(event.point.x, event.point.z)
  if (point) {
    localState.target = point
  }
}

/** Borda luminosa de uma zona privada, feita com 4 caixas finas. */
function ZoneBorder({ zone }: { zone: Zone }) {
  const thickness = 0.06
  const height = 0.025
  const y = 0.045

  return (
    <group>
      <mesh position={[zone.x, y, zone.z - zone.depth / 2]}>
        <boxGeometry args={[zone.width, height, thickness]} />
        <meshStandardMaterial
          color={zone.accent}
          emissive={zone.accent}
          emissiveIntensity={1.4}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[zone.x, y, zone.z + zone.depth / 2]}>
        <boxGeometry args={[zone.width, height, thickness]} />
        <meshStandardMaterial
          color={zone.accent}
          emissive={zone.accent}
          emissiveIntensity={1.4}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[zone.x - zone.width / 2, y, zone.z]}>
        <boxGeometry args={[thickness, height, zone.depth]} />
        <meshStandardMaterial
          color={zone.accent}
          emissive={zone.accent}
          emissiveIntensity={1.4}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[zone.x + zone.width / 2, y, zone.z]}>
        <boxGeometry args={[thickness, height, zone.depth]} />
        <meshStandardMaterial
          color={zone.accent}
          emissive={zone.accent}
          emissiveIntensity={1.4}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}

/** Rótulo da zona, flutuando baixinho sobre o piso. */
function ZoneLabel({ zone }: { zone: Zone }) {
  return (
    <Html
      position={[zone.x, 0.12, zone.z - zone.depth / 2 + 0.55]}
      center
      zIndexRange={[5, 0]}
      style={{ pointerEvents: 'none', userSelect: 'none' }}
    >
      <div
        className="flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1 backdrop-blur-sm"
        style={{
          borderColor: `${zone.accent}55`,
          backgroundColor: 'rgba(2, 6, 23, 0.78)',
        }}
      >
        <span
          className="h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: zone.accent }}
        />
        <span
          className="text-[9px] font-bold uppercase tracking-[0.14em]"
          style={{ color: zone.accent }}
        >
          {zone.name}
        </span>
      </div>
    </Html>
  )
}

/**
 * ============================================================================
 *  Piso, grade, zonas privadas e backdrop
 * ============================================================================
 */
export function Ground() {
  return (
    <group>
      {/* Chão infinito (evita "vazio" quando a câmera é girada) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.62, 0]} receiveShadow>
        <planeGeometry args={[140, 140]} />
        <meshStandardMaterial color="#04070f" roughness={1} metalness={0} />
      </mesh>

      {/* Base do escritório (dá espessura ao piso) */}
      <mesh position={[0, -0.42, 0]} receiveShadow>
        <boxGeometry args={[FLOOR_SIZE + 0.7, 0.45, FLOOR_SIZE + 0.7]} />
        <meshStandardMaterial color="#070d18" roughness={0.95} metalness={0.05} />
        <Edges color="#1b2a40" />
      </mesh>

      {/* Piso clicável */}
      <mesh
        position={[0, -0.1, 0]}
        receiveShadow
        onClick={handleFloorClick}
      >
        <boxGeometry args={[FLOOR_SIZE, 0.2, FLOOR_SIZE]} />
        <meshStandardMaterial
          color={COLORS.floor}
          roughness={0.92}
          metalness={0.08}
        />
      </mesh>

      {/* Grade 20x20 (1 unidade por célula) */}
      <gridHelper
        args={[FLOOR_SIZE, FLOOR_SIZE, COLORS.gridMajor, COLORS.gridMinor]}
        position={[0, 0.012, 0]}
      />

      {/* Linhas de borda do piso */}
      <group position={[0, 0.02, 0]}>
        {[1, -1].map((sign) => (
          <mesh
            key={`x-${sign}`}
            position={[0, 0, (FLOOR_SIZE / 2) * sign]}
          >
            <boxGeometry args={[FLOOR_SIZE, 0.02, 0.05]} />
            <meshStandardMaterial
              color="#2b3b52"
              emissive="#2b3b52"
              emissiveIntensity={0.5}
            />
          </mesh>
        ))}
        {[1, -1].map((sign) => (
          <mesh
            key={`z-${sign}`}
            position={[(FLOOR_SIZE / 2) * sign, 0, 0]}
          >
            <boxGeometry args={[0.05, 0.02, FLOOR_SIZE]} />
            <meshStandardMaterial
              color="#2b3b52"
              emissive="#2b3b52"
              emissiveIntensity={0.5}
            />
          </mesh>
        ))}
      </group>

      {/* Zonas privadas */}
      {ZONES.map((zone) => (
        <group key={zone.id}>
          <mesh
            position={[zone.x, 0.018, zone.z]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
          >
            <planeGeometry args={[zone.width, zone.depth]} />
            <meshStandardMaterial
              color={zone.color}
              transparent
              opacity={0.22}
              roughness={1}
              metalness={0}
              depthWrite={false}
            />
          </mesh>

          {/* Segundo plano bem sutil para dar "luz" à zona */}
          <mesh
            position={[zone.x, 0.024, zone.z]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[zone.width, zone.depth]} />
            <meshBasicMaterial
              color={zone.accent}
              transparent
              opacity={0.05}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>

          <ZoneBorder zone={zone} />
          <ZoneLabel zone={zone} />
        </group>
      ))}
    </group>
  )
}
