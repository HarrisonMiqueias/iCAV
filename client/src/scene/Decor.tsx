import { ZONES } from '../game/world'

/**
 * Vaso de planta low-poly. Posições coincidem com os colisores invisíveis
 * declarados em WALLS (world.ts).
 */
function Plant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Vaso (terracota) */}
      <mesh position={[0, 0.19, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.26, 0.32, 0.38, 10]} />
        <meshStandardMaterial color="#c97c5d" roughness={0.9} />
      </mesh>

      {/* Terra */}
      <mesh position={[0, 0.38, 0]}>
        <cylinderGeometry args={[0.25, 0.25, 0.03, 10]} />
        <meshStandardMaterial color="#6b4a3a" roughness={1} />
      </mesh>

      {/* Caule */}
      <mesh position={[0, 0.62, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.05, 0.5, 6]} />
        <meshStandardMaterial color="#4a7c46" roughness={0.9} />
      </mesh>

      {/* Folhagem (esferas sobrepostas) */}
      <mesh position={[0, 1.02, 0]} castShadow>
        <icosahedronGeometry args={[0.34, 0]} />
        <meshStandardMaterial color="#5aa86b" roughness={0.75} flatShading />
      </mesh>
      <mesh position={[0.18, 0.9, 0.08]} castShadow>
        <icosahedronGeometry args={[0.24, 0]} />
        <meshStandardMaterial color="#468f57" roughness={0.8} flatShading />
      </mesh>
      <mesh position={[-0.16, 0.94, -0.1]} castShadow>
        <icosahedronGeometry args={[0.22, 0]} />
        <meshStandardMaterial color="#7cc487" roughness={0.7} flatShading />
      </mesh>
    </group>
  )
}

/** Cafeteira retrô em cima do balcão. */
function CoffeeMachine() {
  return (
    <group position={[6.2, 0.95, 4.2]}>
      <mesh position={[0, 0.2, 0]} castShadow>
        <boxGeometry args={[0.42, 0.4, 0.32]} />
        <meshStandardMaterial color="#e9e2d6" roughness={0.5} metalness={0.1} />
      </mesh>
      {/* Detalhe terracota da máquina */}
      <mesh position={[0, 0.28, 0.165]}>
        <boxGeometry args={[0.3, 0.12, 0.02]} />
        <meshStandardMaterial color="#d95f43" roughness={0.6} />
      </mesh>
      {/* Luzinhas quentes do painel */}
      <mesh position={[0, 0.08, 0.17]}>
        <boxGeometry args={[0.2, 0.06, 0.03]} />
        <meshStandardMaterial
          color="#ffd9a0"
          emissive="#ffb266"
          emissiveIntensity={0.6}
        />
      </mesh>
      {/* Xícara */}
      <mesh position={[0.25, 0.03, 0.16]} castShadow>
        <cylinderGeometry args={[0.07, 0.06, 0.09, 12]} />
        <meshStandardMaterial color="#fffaf2" roughness={0.35} />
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
        <meshStandardMaterial color="#c98b5e" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.13, 0]} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 0.26, 8]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.65} metalness={0.15} />
      </mesh>
      <mesh position={[0, 0.01, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 0.02, 12]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.85} />
      </mesh>
    </group>
  )
}

/** Tapete redondo no centro do escritório: cor sem bloquear a passagem. */
function Rug() {
  return (
    <group position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh receiveShadow>
        <circleGeometry args={[2.6, 48]} />
        <meshStandardMaterial color="#7ea3c1" roughness={1} />
      </mesh>
      <mesh position={[0, 0.002, 0]}>
        <ringGeometry args={[2.1, 2.35, 48]} />
        <meshStandardMaterial color="#f7e8d3" roughness={1} />
      </mesh>
      <mesh position={[0, 0.004, 0]}>
        <circleGeometry args={[2.1, 48]} />
        <meshStandardMaterial color="#a4bfd4" roughness={1} />
      </mesh>
    </group>
  )
}

/** Quadros coloridos na parede interna da sala de reunião. */
function WallArt() {
  const frames: Array<{
    x: number
    color: string
  }> = [
    { x: -6.7, color: '#e0785f' },
    { x: -4.3, color: '#4f9d8b' },
  ]

  return (
    <group>
      {frames.map((frame) => (
        <group key={frame.x} position={[frame.x, 0.95, -8.37]}>
          <mesh>
            <boxGeometry args={[1.1, 0.8, 0.03]} />
            <meshStandardMaterial color="#f7ead8" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0, 0.02]}>
            <boxGeometry args={[0.9, 0.6, 0.02]} />
            <meshStandardMaterial color={frame.color} roughness={0.7} />
          </mesh>
        </group>
      ))}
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

      <Rug />
      <WallArt />

      <CoffeeMachine />
      <Stool position={[4.8, 0, 5.0]} />
      <Stool position={[6.2, 0, 5.0]} />

      {/* Faixa colorida no chão em volta do balcão (só estética) */}
      {cafe && (
        <mesh
          position={[cafe.x, 0.03, cafe.z + 1.35]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[3.2, 0.05]} />
          <meshBasicMaterial
            color={cafe.accent}
            transparent
            opacity={0.4}
            toneMapped={false}
          />
        </mesh>
      )}
    </group>
  )
}
