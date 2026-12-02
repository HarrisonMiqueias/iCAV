import { ZONES } from '../game/world'

/**
 * Vaso de planta low-poly. Posições coincidem com os colisores invisíveis
 * declarados em WALLS (world.ts).
 */
function Plant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Vaso */}
      <mesh position={[0, 0.19, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.26, 0.32, 0.38, 10]} />
        <meshStandardMaterial color="#6b3b2a" roughness={0.9} />
      </mesh>

      {/* Terra */}
      <mesh position={[0, 0.38, 0]}>
        <cylinderGeometry args={[0.25, 0.25, 0.03, 10]} />
        <meshStandardMaterial color="#2c1a12" roughness={1} />
      </mesh>

      {/* Caule */}
      <mesh position={[0, 0.62, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.05, 0.5, 6]} />
        <meshStandardMaterial color="#3f6212" roughness={0.9} />
      </mesh>

      {/* Folhagem (esferas sobrepostas) */}
      <mesh position={[0, 1.02, 0]} castShadow>
        <icosahedronGeometry args={[0.34, 0]} />
        <meshStandardMaterial color="#22c55e" roughness={0.75} flatShading />
      </mesh>
      <mesh position={[0.18, 0.9, 0.08]} castShadow>
        <icosahedronGeometry args={[0.24, 0]} />
        <meshStandardMaterial color="#16a34a" roughness={0.8} flatShading />
      </mesh>
      <mesh position={[-0.16, 0.94, -0.1]} castShadow>
        <icosahedronGeometry args={[0.22, 0]} />
        <meshStandardMaterial color="#4ade80" roughness={0.7} flatShading />
      </mesh>
    </group>
  )
}

/** Cafeteira decorativa em cima do balcão. */
function CoffeeMachine() {
  return (
    <group position={[6.2, 0.95, 4.2]}>
      <mesh position={[0, 0.2, 0]} castShadow>
        <boxGeometry args={[0.42, 0.4, 0.32]} />
        <meshStandardMaterial color="#1f2937" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.08, 0.17]}>
        <boxGeometry args={[0.2, 0.1, 0.03]} />
        <meshStandardMaterial
          color="#67e8f9"
          emissive="#22d3ee"
          emissiveIntensity={1.2}
          toneMapped={false}
        />
      </mesh>
      {/* Xícara */}
      <mesh position={[0.25, 0.03, 0.16]} castShadow>
        <cylinderGeometry args={[0.07, 0.06, 0.09, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>
    </group>
  )
}

/** Banquinhos em volta do balcão do café. */
function Stool({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.27, 0]} castShadow>
        <cylinderGeometry args={[0.17, 0.19, 0.06, 12]} />
        <meshStandardMaterial color="#b45309" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.13, 0]} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 0.26, 8]} />
        <meshStandardMaterial color="#3f2a1d" roughness={0.6} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0.01, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 0.02, 12]} />
        <meshStandardMaterial color="#3f2a1d" roughness={0.8} />
      </mesh>
    </group>
  )
}

/** Elementos puramente visuais (sem colisão, exceto os vasos). */
export function Decor() {
  const cafe = ZONES.find((z) => z.id === 'cafe')

  return (
    <group>
      <Plant position={[9.35, 0, -9.35]} />
      <Plant position={[9.35, 0, 9.35]} />
      <Plant position={[-9.35, 0, 9.35]} />

      <CoffeeMachine />
      <Stool position={[4.8, 0, 5.0]} />
      <Stool position={[6.2, 0, 5.0]} />

      {/* Faixa luminosa no chão em volta do balcão (só estética) */}
      {cafe && (
        <mesh
          position={[cafe.x, 0.03, cafe.z + 1.35]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[3.2, 0.05]} />
          <meshBasicMaterial
            color={cafe.accent}
            transparent
            opacity={0.35}
            toneMapped={false}
          />
        </mesh>
      )}
    </group>
  )
}
