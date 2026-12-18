import { Edges } from '@react-three/drei'
import { ZONES } from '../game/world'

type Vec3 = [number, number, number]

/**
 * ============================================================================
 *  Mobiliário do escritório
 * ============================================================================
 *  Tudo aqui é low-poly e feito com primitivas para manter o MVP leve.
 *  As peças grandes têm colisores correspondentes em `WALLS` (world.ts) com
 *  `visible: false`, então o que parece sólido também bloqueia o avatar.
 * ============================================================================
 */

/** Vaso de planta low-poly (usado nos cantos e dentro das salas). */
function Plant({
  position,
  scale = 1,
}: {
  position: Vec3
  scale?: number
}) {
  return (
    <group position={position} scale={[scale, scale, scale]}>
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

/** Caneca simples sobre uma superfície (position.y = altura da superfície). */
function Mug({ position, color = '#f7f1e6' }: { position: Vec3; color?: string }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.045, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.042, 0.09, 10]} />
        <meshStandardMaterial color={color} roughness={0.35} />
      </mesh>
      <mesh position={[0.055, 0.045, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.032, 0.009, 6, 10]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
    </group>
  )
}

/** Laptop aberto usado na mesa de reunião e nas estações. */
function Laptop({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.015, 0]} castShadow>
        <boxGeometry args={[0.56, 0.03, 0.38]} />
        <meshStandardMaterial color="#3a3f47" roughness={0.55} metalness={0.25} />
      </mesh>
      <mesh position={[0, 0.18, -0.19]} rotation={[-0.32, 0, 0]} castShadow>
        <boxGeometry args={[0.56, 0.34, 0.025]} />
        <meshStandardMaterial color="#2f343b" roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.2, -0.165]} rotation={[-0.32, 0, 0]}>
        <boxGeometry args={[0.5, 0.28, 0.006]} />
        <meshStandardMaterial
          color="#6e8aa6"
          emissive="#4b6a86"
          emissiveIntensity={0.35}
          roughness={0.3}
        />
      </mesh>
    </group>
  )
}

/** Cafeteira/espresso em cima do balcão. */
function CoffeeMachine({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.2, 0]} castShadow>
        <boxGeometry args={[0.42, 0.4, 0.32]} />
        <meshStandardMaterial color="#e9e2d6" roughness={0.5} metalness={0.1} />
      </mesh>
      {/* Detalhe terracota da máquina */}
      <mesh position={[0, 0.28, 0.165]}>
        <boxGeometry args={[0.3, 0.12, 0.02]} />
        <meshStandardMaterial color="#d95f43" roughness={0.6} />
      </mesh>
      {/* Painel com luzinhas quentes */}
      <mesh position={[0, 0.08, 0.17]}>
        <boxGeometry args={[0.2, 0.06, 0.03]} />
        <meshStandardMaterial
          color="#ffd9a0"
          emissive="#ffb266"
          emissiveIntensity={0.6}
        />
      </mesh>
      {/* Bico do café */}
      <mesh position={[0, 0.1, 0.19]}>
        <cylinderGeometry args={[0.015, 0.015, 0.06, 8]} />
        <meshStandardMaterial color="#6b6b6b" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Xícara embaixo do bico */}
      <Mug position={[0.03, 0.01, 0.19]} color="#fffaf2" />
    </group>
  )
}

/** Moedor de café. */
function Grinder({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.1, 0]} castShadow>
        <boxGeometry args={[0.18, 0.2, 0.18]} />
        <meshStandardMaterial color="#4b4f55" roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.27, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.12, 0.16, 10]} />
        <meshStandardMaterial color="#c9d2d8" roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0.37, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.04, 8]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.8} />
      </mesh>
    </group>
  )
}

/** Chaleira elétrica. */
function Kettle({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.12, 0]} castShadow>
        <cylinderGeometry args={[0.11, 0.13, 0.24, 12]} />
        <meshStandardMaterial color="#dfe6ea" roughness={0.35} metalness={0.35} />
      </mesh>
      <mesh position={[0.12, 0.18, 0]} rotation={[0, 0, -0.5]}>
        <cylinderGeometry args={[0.015, 0.025, 0.16, 8]} />
        <meshStandardMaterial color="#9aa4ab" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.25, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.03, 10]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.8} />
      </mesh>
    </group>
  )
}

/** Torre de xícaras empilhadas. */
function CupStack({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      {[0, 0.055, 0.11, 0.165].map((y) => (
        <mesh key={y} position={[0, 0.045 + y, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.065, 0.05, 12]} />
          <meshStandardMaterial color="#fbf7ef" roughness={0.35} />
        </mesh>
      ))}
    </group>
  )
}

/** Suporte de doces com cúpula de vidro (simplificada). */
function PastryStand({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.02, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.2, 0.04, 14]} />
        <meshStandardMaterial color="#c9ab85" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.17, 0.17, 0.1, 14]} />
        <meshStandardMaterial color="#e2c7a6" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.23, 0]}>
        <sphereGeometry args={[0.19, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial
          color="#d5e2e5"
          transparent
          opacity={0.35}
          roughness={0.15}
          metalness={0.1}
        />
      </mesh>
    </group>
  )
}

/** Torneira e cuba do balcão auxiliar. */
function Sink({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.005, 0]}>
        <boxGeometry args={[0.5, 0.02, 0.55]} />
        <meshStandardMaterial color="#7c858b" roughness={0.4} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.03, 0]}>
        <boxGeometry args={[0.4, 0.02, 0.45]} />
        <meshStandardMaterial color="#4d555a" roughness={0.3} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.18, -0.16]}>
        <cylinderGeometry args={[0.025, 0.025, 0.3, 8]} />
        <meshStandardMaterial color="#aeb7bd" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.32, -0.08]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.022, 0.022, 0.18, 8]} />
        <meshStandardMaterial color="#aeb7bd" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
  )
}

/** Banqueta alta do balcão/mesa alta. */
function Stool({
  position,
  height = 0.62,
}: {
  position: Vec3
  height?: number
}) {
  return (
    <group position={position}>
      <mesh position={[0, height, 0]} castShadow>
        <cylinderGeometry args={[0.17, 0.19, 0.06, 12]} />
        <meshStandardMaterial color="#c98b5e" roughness={0.75} />
      </mesh>
      <mesh position={[0, (height + 0.04) / 2, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.035, height - 0.04, 8]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.65} metalness={0.15} />
      </mesh>
      <mesh position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 0.04, 12]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.85} />
      </mesh>
      <mesh position={[0, height * 0.42, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.17, 0.018, 6, 14]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.7} metalness={0.2} />
      </mesh>
    </group>
  )
}

/** Cadeira de escritório com base em estrela. */
function OfficeChair({
  position,
  rotation = 0,
  color = '#5b8fc9',
}: {
  position: Vec3
  rotation?: number
  color?: string
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* Assento */}
      <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.52, 0.1, 0.5]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      {/* Encosto */}
      <mesh position={[0, 0.77, -0.24]} rotation={[0.12, 0, 0]} castShadow>
        <boxGeometry args={[0.5, 0.55, 0.09]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      {/* Haste */}
      <mesh position={[0, 0.27, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.4, 8]} />
        <meshStandardMaterial color="#6f767d" metalness={0.5} roughness={0.4} />
      </mesh>
      {/* Base em estrela */}
      {[0, 1, 2, 3, 4].map((i) => {
        const angle = (i / 5) * Math.PI * 2
        return (
          <mesh
            key={i}
            position={[Math.cos(angle) * 0.17, 0.07, Math.sin(angle) * 0.17]}
            rotation={[0, -angle, 0]}
            castShadow
          >
            <boxGeometry args={[0.34, 0.04, 0.06]} />
            <meshStandardMaterial color="#5b6168" metalness={0.4} roughness={0.5} />
          </mesh>
        )
      })}
    </group>
  )
}

/** Estação de trabalho: mesa + monitor + teclado + cadeira. */
function Desk({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* Tampo */}
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.2, 0.08, 1.1]} />
        <meshStandardMaterial color="#d9b98a" roughness={0.7} />
        <Edges color="#a97c4f" threshold={15} />
      </mesh>

      {/* Pernas */}
      {[
        [-0.98, -0.42],
        [0.98, -0.42],
        [-0.98, 0.42],
        [0.98, 0.42],
      ].map(([x, z], index) => (
        <mesh key={index} position={[x, 0.36, z]} castShadow>
          <boxGeometry args={[0.08, 0.7, 0.08]} />
          <meshStandardMaterial color="#8a5c3b" roughness={0.7} />
        </mesh>
      ))}

      {/* Gaveteiro */}
      <mesh position={[0.72, 0.4, -0.08]} castShadow>
        <boxGeometry args={[0.55, 0.62, 0.85]} />
        <meshStandardMaterial color="#b07a4f" roughness={0.75} />
      </mesh>

      {/* Monitor */}
      <group position={[0, 0.78, 0.32]}>
        <mesh position={[0, 0.06, 0]} castShadow>
          <boxGeometry args={[0.4, 0.03, 0.22]} />
          <meshStandardMaterial color="#3a3f47" roughness={0.5} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.28, 0]}>
          <cylinderGeometry args={[0.035, 0.035, 0.4, 8]} />
          <meshStandardMaterial color="#3a3f47" roughness={0.5} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.58, 0]} castShadow>
          <boxGeometry args={[0.95, 0.55, 0.05]} />
          <meshStandardMaterial color="#2f343b" roughness={0.5} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.58, -0.032]}>
          <boxGeometry args={[0.87, 0.47, 0.01]} />
          <meshStandardMaterial
            color="#6e8aa6"
            emissive="#4b6a86"
            emissiveIntensity={0.3}
            roughness={0.3}
          />
        </mesh>
      </group>

      {/* Teclado e mouse */}
      <mesh position={[0, 0.79, -0.05]}>
        <boxGeometry args={[0.62, 0.03, 0.18]} />
        <meshStandardMaterial color="#3a3f47" roughness={0.6} />
      </mesh>
      <mesh position={[0.45, 0.79, -0.02]}>
        <boxGeometry args={[0.09, 0.04, 0.13]} />
        <meshStandardMaterial color="#3a3f47" roughness={0.6} />
      </mesh>

      {/* Detalhes em cima da mesa */}
      <Mug position={[-0.72, 0.79, 0.08]} />
      <mesh position={[-0.55, 0.79, -0.28]} rotation={[0, 0.2, 0]}>
        <boxGeometry args={[0.34, 0.012, 0.44]} />
        <meshStandardMaterial color="#fbf7ef" roughness={0.9} />
      </mesh>

      {/* Luminária de mesa */}
      <group position={[0.82, 0.78, 0.28]}>
        <mesh position={[0, 0.015, 0]}>
          <cylinderGeometry args={[0.09, 0.1, 0.03, 10]} />
          <meshStandardMaterial color="#4b4f55" metalness={0.4} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.18, 0]}>
          <cylinderGeometry args={[0.018, 0.018, 0.34, 8]} />
          <meshStandardMaterial color="#4b4f55" metalness={0.4} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.36, 0]}>
          <coneGeometry args={[0.12, 0.13, 10, 1, true]} />
          <meshStandardMaterial
            color="#d9a441"
            side={2}
            emissive="#ffcf7a"
            emissiveIntensity={0.25}
          />
        </mesh>
      </group>
    </group>
  )
}

/** Estação completa (mesa + cadeira posicionada à frente). */
function Workstation({
  position,
  rotation = 0,
  chairColor = '#5b8fc9',
}: {
  position: Vec3
  rotation?: number
  chairColor?: string
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Desk position={[0, 0, 0]} />
      <OfficeChair position={[0, 0, -1.2]} color={chairColor} />
    </group>
  )
}

/** Mesa longa da sala de reunião, com cadeiras e objetos de reunião. */
function ConferenceTable({ position }: { position: Vec3 }) {
  const chairs: Array<{ x: number; z: number; rotation: number; color: string }> = [
    // Lado norte
    { x: -2.1, z: -1.95, rotation: 0, color: '#5b8fc9' },
    { x: -0.7, z: -1.95, rotation: 0, color: '#4f9d8b' },
    { x: 0.7, z: -1.95, rotation: 0, color: '#8c6cc9' },
    { x: 2.1, z: -1.95, rotation: 0, color: '#d9a441' },
    // Lado sul
    { x: -2.1, z: 1.95, rotation: Math.PI, color: '#4f9d8b' },
    { x: -0.7, z: 1.95, rotation: Math.PI, color: '#5b8fc9' },
    { x: 0.7, z: 1.95, rotation: Math.PI, color: '#d9a441' },
    { x: 2.1, z: 1.95, rotation: Math.PI, color: '#8c6cc9' },
    // Cabeceiras
    { x: -3.5, z: 0, rotation: Math.PI / 2, color: '#3f7f8a' },
    { x: 3.5, z: 0, rotation: -Math.PI / 2, color: '#3f7f8a' },
  ]

  return (
    <group position={position}>
      {/* Cadeiras ao redor da mesa */}
      {chairs.map((chair, index) => (
        <OfficeChair
          key={index}
          position={[chair.x, 0, chair.z]}
          rotation={chair.rotation}
          color={chair.color}
        />
      ))}

      {/* Tampo */}
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[6.2, 0.16, 2.8]} />
        <meshStandardMaterial color="#c99d72" roughness={0.65} />
        <Edges color="#8a5c3b" threshold={15} />
      </mesh>

      {/* Painéis de apoio */}
      <mesh position={[-2.6, 0.36, 0]} castShadow>
        <boxGeometry args={[0.18, 0.72, 2.1]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.75} />
      </mesh>
      <mesh position={[2.6, 0.36, 0]} castShadow>
        <boxGeometry args={[0.18, 0.72, 2.1]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.75} />
      </mesh>

      {/* Objetos de reunião */}
      <Laptop position={[-2.0, 0.86, 0.1]} rotation={0.2} />
      <Laptop position={[1.6, 0.86, -0.15]} rotation={-0.5} />
      <Mug position={[-0.8, 0.86, 0.65]} />
      <Mug position={[0.35, 0.86, 0.65]} color="#dce7ee" />
      <Mug position={[2.1, 0.86, 0.55]} color="#efe0cf" />
      <Mug position={[-2.3, 0.86, -0.6]} color="#efe0cf" />
      {/* Speakerphone central */}
      <mesh position={[0, 0.88, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.22, 0.06, 16]} />
        <meshStandardMaterial color="#3a3f47" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.92, 0]}>
        <cylinderGeometry args={[0.12, 0.12, 0.02, 16]} />
        <meshStandardMaterial
          color="#7f8b96"
          emissive="#5b8fc9"
          emissiveIntensity={0.25}
        />
      </mesh>
      {/* Bloco de notas */}
      <mesh position={[0.3, 0.87, -0.55]} rotation={[0, -0.2, 0]}>
        <boxGeometry args={[0.4, 0.015, 0.3]} />
        <meshStandardMaterial color="#fbf7ef" roughness={0.9} />
      </mesh>
    </group>
  )
}

/** Quadro branco com rabiscos e bandeja de marcadores. */
function Whiteboard({ position }: { position: Vec3 }) {
  const scribbles: Array<{
    x: number
    y: number
    width: number
    color: string
    rotation: number
  }> = [
    { x: -1.25, y: 0.34, width: 1.15, color: '#e0785f', rotation: 0.04 },
    { x: 0.25, y: 0.12, width: 1.55, color: '#4f9d8b', rotation: -0.02 },
    { x: 1.25, y: -0.32, width: 0.9, color: '#5b8fc9', rotation: 0.05 },
    { x: -0.85, y: -0.42, width: 0.75, color: '#d9a441', rotation: -0.03 },
  ]

  return (
    <group position={position}>
      {/* Moldura */}
      <mesh castShadow>
        <boxGeometry args={[4.4, 1.55, 0.06]} />
        <meshStandardMaterial color="#cfc9d8" roughness={0.8} />
      </mesh>
      {/* Superfície branca */}
      <mesh position={[0, 0, 0.04]}>
        <boxGeometry args={[4.1, 1.25, 0.03]} />
        <meshStandardMaterial color="#fbfcfd" roughness={0.35} />
      </mesh>
      {/* Rabiscos */}
      {scribbles.map((item, index) => (
        <mesh
          key={index}
          position={[item.x, item.y, 0.06]}
          rotation={[0, 0, item.rotation]}
        >
          <boxGeometry args={[item.width, 0.035, 0.01]} />
          <meshStandardMaterial color={item.color} roughness={0.7} />
        </mesh>
      ))}
      {/* Bandeja */}
      <mesh position={[0, -0.72, 0.08]} castShadow>
        <boxGeometry args={[4.2, 0.05, 0.14]} />
        <meshStandardMaterial color="#b7b1c2" roughness={0.7} />
      </mesh>
      {/* Marcadores deitados */}
      {['#e0785f', '#4f9d8b', '#5b8fc9'].map((color, index) => (
        <mesh
          key={color}
          position={[-1.2 + index * 0.35, -0.68, 0.12]}
          rotation={[0, 0, Math.PI / 2]}
        >
          <cylinderGeometry args={[0.025, 0.025, 0.26, 8]} />
          <meshStandardMaterial color={color} roughness={0.6} />
        </mesh>
      ))}
    </group>
  )
}

/** TV de parede usada na sala de reunião. */
function WallDisplay({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh castShadow>
        <boxGeometry args={[2.5, 1.45, 0.07]} />
        <meshStandardMaterial color="#252a31" roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0, 0.045]}>
        <boxGeometry args={[2.35, 1.3, 0.02]} />
        <meshStandardMaterial
          color="#33404f"
          emissive="#4b6a86"
          emissiveIntensity={0.18}
          roughness={0.3}
        />
      </mesh>
      <mesh position={[0, -0.68, 0.045]}>
        <cylinderGeometry args={[0.02, 0.02, 0.02, 8]} />
        <meshStandardMaterial
          color="#7fd1a0"
          emissive="#7fd1a0"
          emissiveIntensity={0.5}
        />
      </mesh>
    </group>
  )
}

/** Quadros decorativos (dois por grupo). */
function WallArt({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  const frames = [
    { x: -0.95, color: '#e0785f' },
    { x: 0.95, color: '#4f9d8b' },
  ]

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {frames.map((frame) => (
        <group key={frame.x} position={[frame.x, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[1.1, 0.8, 0.03]} />
            <meshStandardMaterial color="#f7ead8" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0, 0.025]}>
            <boxGeometry args={[0.9, 0.6, 0.02]} />
            <meshStandardMaterial color={frame.color} roughness={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** Relógio de parede simples. */
function WallClock({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 0.05, 20]} />
        <meshStandardMaterial color="#4b4f55" roughness={0.4} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0, 0.035]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 0.02, 20]} />
        <meshStandardMaterial color="#fbf7ef" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.09, 0.055]}>
        <boxGeometry args={[0.02, 0.18, 0.01]} />
        <meshStandardMaterial color="#3a3f47" />
      </mesh>
      <mesh position={[0.06, 0.03, 0.055]} rotation={[0, 0, 0.7]}>
        <boxGeometry args={[0.02, 0.14, 0.01]} />
        <meshStandardMaterial color="#3a3f47" />
      </mesh>
    </group>
  )
}

/** Aparador baixo com objetos decorativos (sala de reunião). */
function Credenza({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.55, 0.95, 3.4]} />
        <meshStandardMaterial color="#a9744b" roughness={0.75} />
        <Edges color="#7d5233" threshold={15} />
      </mesh>
      <mesh position={[0, 0.99, 0]}>
        <boxGeometry args={[0.62, 0.05, 3.5]} />
        <meshStandardMaterial color="#d9b98a" roughness={0.6} />
      </mesh>
      {/* Frestas das gavetas */}
      {[0.35, 0.65, 0.85].map((y) => (
        <mesh key={y} position={[0.29, y, 0]}>
          <boxGeometry args={[0.015, 0.02, 3.0]} />
          <meshStandardMaterial color="#7d5233" roughness={0.8} />
        </mesh>
      ))}
      {[-1.1, 0.2, 1.1].map((z) => (
        <mesh key={z} position={[0.29, 0.55, z]}>
          <boxGeometry args={[0.02, 0.06, 0.18]} />
          <meshStandardMaterial color="#e6d7c4" roughness={0.6} />
        </mesh>
      ))}
      {/* Vaso e livros em cima */}
      <mesh position={[0, 1.12, -1.1]} castShadow>
        <cylinderGeometry args={[0.1, 0.13, 0.22, 10]} />
        <meshStandardMaterial color="#c97c5d" roughness={0.85} />
      </mesh>
      <mesh position={[0, 1.25, -1.1]}>
        <icosahedronGeometry args={[0.16, 0]} />
        <meshStandardMaterial color="#5aa86b" roughness={0.75} flatShading />
      </mesh>
      {[0, 1, 2].map((index) => (
        <mesh
          key={index}
          position={[0, 1.04 + index * 0.06, 0.4 + index * 0.06]}
          rotation={[0, 0.1, 0]}
          castShadow
        >
          <boxGeometry args={[0.24, 0.06, 0.32]} />
          <meshStandardMaterial
            color={['#5b8fc9', '#e0785f', '#d9a441'][index]}
            roughness={0.8}
          />
        </mesh>
      ))}
    </group>
  )
}

/** Estante de livros aberta (fundo + prateleiras + livros). */
function Bookshelf({ position }: { position: Vec3 }) {
  const shelves = [0.22, 0.66, 1.1, 1.54]
  const bookColors = [
    '#e0785f',
    '#5b8fc9',
    '#4f9d8b',
    '#d9a441',
    '#8c6cc9',
    '#c76b98',
    '#7a9e5a',
    '#b06a4a',
  ]

  return (
    <group position={position}>
      {/* Fundo */}
      <mesh position={[-0.27, 0.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.08, 1.9, 3.4]} />
        <meshStandardMaterial color="#8f6848" roughness={0.8} />
      </mesh>
      {/* Laterais */}
      <mesh position={[0, 0.95, -1.67]} castShadow>
        <boxGeometry args={[0.6, 1.9, 0.06]} />
        <meshStandardMaterial color="#9c6b46" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.95, 1.67]} castShadow>
        <boxGeometry args={[0.6, 1.9, 0.06]} />
        <meshStandardMaterial color="#9c6b46" roughness={0.8} />
      </mesh>
      {/* Topo e base */}
      <mesh position={[0, 1.9, 0]} castShadow>
        <boxGeometry args={[0.6, 0.06, 3.4]} />
        <meshStandardMaterial color="#9c6b46" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[0.6, 0.08, 3.4]} />
        <meshStandardMaterial color="#7d5233" roughness={0.8} />
      </mesh>
      {/* Prateleiras */}
      {shelves.map((y) => (
        <mesh key={y} position={[0, y, 0]} castShadow>
          <boxGeometry args={[0.55, 0.05, 3.2]} />
          <meshStandardMaterial color="#9c6b46" roughness={0.8} />
        </mesh>
      ))}
      {/* Livros */}
      {shelves.map((y, row) =>
        Array.from({ length: 9 }).map((_, index) => {
          const height = 0.2 + ((index + row) % 3) * 0.05
          return (
            <mesh
              key={`${row}-${index}`}
              position={[0.02, y + 0.045 + height / 2, -1.42 + index * 0.34]}
              castShadow
            >
              <boxGeometry args={[0.24, height, 0.24]} />
              <meshStandardMaterial
                color={bookColors[(row * 9 + index) % bookColors.length]}
                roughness={0.85}
              />
            </mesh>
          )
        })
      )}
    </group>
  )
}

/** Sofá de dois/três lugares. A frente olha para +Z. */
function Sofa({
  position,
  rotation = 0,
  color = '#4f8f8b',
}: {
  position: Vec3
  rotation?: number
  color?: string
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* Base */}
      <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.0, 0.35, 1.0]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      {/* Assentos */}
      <mesh position={[-0.72, 0.5, 0.04]} castShadow>
        <boxGeometry args={[1.35, 0.18, 0.82]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      <mesh position={[0.72, 0.5, 0.04]} castShadow>
        <boxGeometry args={[1.35, 0.18, 0.82]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      {/* Encosto */}
      <mesh position={[0, 0.73, -0.36]} castShadow>
        <boxGeometry args={[3.0, 0.62, 0.26]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      {/* Almofadas do encosto */}
      <mesh position={[-0.72, 0.78, -0.22]} rotation={[0.12, 0, 0]} castShadow>
        <boxGeometry args={[1.3, 0.48, 0.16]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      <mesh position={[0.72, 0.78, -0.22]} rotation={[0.12, 0, 0]} castShadow>
        <boxGeometry args={[1.3, 0.48, 0.16]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      {/* Braços */}
      <mesh position={[-1.42, 0.55, 0]} castShadow>
        <boxGeometry args={[0.22, 0.55, 1.0]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      <mesh position={[1.42, 0.55, 0]} castShadow>
        <boxGeometry args={[0.22, 0.55, 1.0]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      {/* Pés */}
      {[
        [-1.3, -0.35],
        [1.3, -0.35],
        [-1.3, 0.35],
        [1.3, 0.35],
      ].map(([x, z], index) => (
        <mesh key={index} position={[x, 0.08, z]}>
          <boxGeometry args={[0.08, 0.16, 0.08]} />
          <meshStandardMaterial color="#6b4a3a" roughness={0.8} />
        </mesh>
      ))}
    </group>
  )
}

/** Poltrona individual. A frente olha para +Z. */
function Armchair({
  position,
  rotation = 0,
  color = '#b06a4a',
}: {
  position: Vec3
  rotation?: number
  color?: string
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.95, 0.32, 0.9]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.48, 0.05]} castShadow>
        <boxGeometry args={[0.78, 0.16, 0.72]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.7, -0.33]} castShadow>
        <boxGeometry args={[0.95, 0.55, 0.22]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      <mesh position={[-0.42, 0.52, 0]} castShadow>
        <boxGeometry args={[0.16, 0.5, 0.9]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      <mesh position={[0.42, 0.52, 0]} castShadow>
        <boxGeometry args={[0.16, 0.5, 0.9]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      {[
        [-0.36, -0.32],
        [0.36, -0.32],
        [-0.36, 0.32],
        [0.36, 0.32],
      ].map(([x, z], index) => (
        <mesh key={index} position={[x, 0.08, z]}>
          <boxGeometry args={[0.07, 0.16, 0.07]} />
          <meshStandardMaterial color="#6b4a3a" roughness={0.8} />
        </mesh>
      ))}
    </group>
  )
}

/** Mesinha de centro com livros e caneca. */
function CoffeeTable({
  position,
  rotation = 0,
}: {
  position: Vec3
  rotation?: number
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.7, 0.08, 0.9]} />
        <meshStandardMaterial color="#c99d72" roughness={0.65} />
        <Edges color="#8a5c3b" threshold={15} />
      </mesh>
      {[
        [-0.72, -0.32],
        [0.72, -0.32],
        [-0.72, 0.32],
        [0.72, 0.32],
      ].map(([x, z], index) => (
        <mesh key={index} position={[x, 0.19, z]} castShadow>
          <boxGeometry args={[0.07, 0.38, 0.07]} />
          <meshStandardMaterial color="#8a5c3b" roughness={0.75} />
        </mesh>
      ))}
      {/* Livros e caneca */}
      <mesh position={[-0.32, 0.48, 0]} rotation={[0, 0.2, 0]} castShadow>
        <boxGeometry args={[0.42, 0.05, 0.3]} />
        <meshStandardMaterial color="#5b8fc9" roughness={0.8} />
      </mesh>
      <mesh position={[-0.32, 0.54, 0]} rotation={[0, 0.1, 0]} castShadow>
        <boxGeometry args={[0.38, 0.04, 0.28]} />
        <meshStandardMaterial color="#e0785f" roughness={0.8} />
      </mesh>
      <Mug position={[0.45, 0.46, 0.1]} />
    </group>
  )
}

/** Tapete com borda, usado nas áreas sociais. */
function Rug({
  position,
  width,
  depth,
  color,
  border,
  rotation = 0,
}: {
  position: Vec3
  width: number
  depth: number
  color: string
  border: string
  rotation?: number
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.026, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial color={border} roughness={1} />
      </mesh>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[Math.max(0.1, width - 0.3), Math.max(0.1, depth - 0.3)]} />
        <meshStandardMaterial color={color} roughness={1} />
      </mesh>
    </group>
  )
}

/** Balcão do café (topo claro + corpo em madeira). */
function Counter({
  position,
  width,
  depth,
}: {
  position: Vec3
  width: number
  depth: number
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.92, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, 0.1, depth]} />
        <meshStandardMaterial color="#f2e4cf" roughness={0.45} />
        <Edges color="#c9ab85" threshold={15} />
      </mesh>
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[Math.max(0.1, width - 0.12), 0.84, Math.max(0.1, depth - 0.1)]} />
        <meshStandardMaterial color="#c98b5e" roughness={0.72} />
      </mesh>
      <mesh position={[0, 0.07, 0]}>
        <boxGeometry args={[Math.max(0.1, width - 0.3), 0.1, Math.max(0.1, depth - 0.2)]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.85} />
      </mesh>
    </group>
  )
}

/** Geladeira/frigobar com ímãs coloridos. */
function Fridge({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.9, 1.7, 0.9]} />
        <meshStandardMaterial color="#dfe6ea" roughness={0.45} metalness={0.15} />
      </mesh>
      {/* Divisão freezer/geladeira */}
      <mesh position={[0, 1.18, 0.46]}>
        <boxGeometry args={[0.82, 0.02, 0.02]} />
        <meshStandardMaterial color="#9aa4ab" roughness={0.5} />
      </mesh>
      {/* Puxadores */}
      <mesh position={[0.3, 1.38, 0.47]}>
        <boxGeometry args={[0.04, 0.16, 0.04]} />
        <meshStandardMaterial color="#7c858b" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0.3, 0.92, 0.47]}>
        <boxGeometry args={[0.04, 0.28, 0.04]} />
        <meshStandardMaterial color="#7c858b" metalness={0.5} roughness={0.4} />
      </mesh>
      {/* Ímãs */}
      {[
        [-0.22, 1.42, '#e0785f'],
        [0.02, 1.3, '#5b8fc9'],
        [-0.18, 1.06, '#d9a441'],
        [0.14, 0.7, '#4f9d8b'],
      ].map(([x, y, color], index) => (
        <mesh key={index} position={[x as number, y as number, 0.47]}>
          <boxGeometry args={[0.08, 0.08, 0.02]} />
          <meshStandardMaterial color={color as string} roughness={0.6} />
        </mesh>
      ))}
    </group>
  )
}

/** Bebedouro com galão azul. */
function WaterCooler({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.5, 1.0, 0.5]} />
        <meshStandardMaterial color="#eef2f4" roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.22, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.22, 0.5, 14]} />
        <meshStandardMaterial
          color="#5b9fd6"
          transparent
          opacity={0.75}
          roughness={0.25}
        />
      </mesh>
      <mesh position={[0, 1.48, 0]}>
        <cylinderGeometry args={[0.1, 0.14, 0.06, 12]} />
        <meshStandardMaterial color="#cfd8dd" roughness={0.5} />
      </mesh>
      {/* Torneiras */}
      <mesh position={[-0.12, 0.72, 0.26]}>
        <boxGeometry args={[0.05, 0.1, 0.04]} />
        <meshStandardMaterial color="#5b6168" metalness={0.4} />
      </mesh>
      <mesh position={[0.12, 0.72, 0.26]}>
        <boxGeometry args={[0.05, 0.1, 0.04]} />
        <meshStandardMaterial color="#c76b98" metalness={0.3} />
      </mesh>
      {/* Copos descartáveis */}
      <mesh position={[0, 0.62, 0.27]}>
        <cylinderGeometry args={[0.05, 0.045, 0.18, 10]} />
        <meshStandardMaterial color="#fbf7ef" roughness={0.5} />
      </mesh>
    </group>
  )
}

/** Aparador baixo de snacks. */
function SnackCabinet({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.4, 0.9, 0.5]} />
        <meshStandardMaterial color="#b07a4f" roughness={0.75} />
        <Edges color="#7d5233" threshold={15} />
      </mesh>
      <mesh position={[0, 0.93, 0]}>
        <boxGeometry args={[2.5, 0.06, 0.6]} />
        <meshStandardMaterial color="#d9b98a" roughness={0.6} />
      </mesh>
      {/* Portas */}
      {[-0.6, 0.6].map((x) => (
        <mesh key={x} position={[x, 0.47, 0.26]}>
          <boxGeometry args={[1.05, 0.72, 0.02]} />
          <meshStandardMaterial color="#c98b5e" roughness={0.7} />
        </mesh>
      ))}
      {[-0.06, 0.06].map((x) => (
        <mesh key={x} position={[x, 0.47, 0.3]}>
          <boxGeometry args={[0.03, 0.12, 0.03]} />
          <meshStandardMaterial color="#7d5233" metalness={0.3} />
        </mesh>
      ))}
      {/* Potes e lanches em cima */}
      {[-0.75, -0.25, 0.3, 0.8].map((x, index) => (
        <mesh key={x} position={[x, 1.05, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.12, 0.2, 10]} />
          <meshStandardMaterial
            color={['#e0785f', '#d9a441', '#4f9d8b', '#8c6cc9'][index]}
            roughness={0.6}
          />
        </mesh>
      ))}
      <Plant position={[1.0, 0.96, -0.02]} scale={0.35} />
    </group>
  )
}

/** Mesa alta redonda com banquetas. */
function HighTable({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.68, 0.68, 0.08, 18]} />
        <meshStandardMaterial color="#d9b98a" roughness={0.6} />
        <Edges color="#a97c4f" threshold={15} />
      </mesh>
      <mesh position={[0, 0.47, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.09, 0.9, 10]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.7} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.4, 0.45, 0.08, 14]} />
        <meshStandardMaterial color="#8a5c3b" roughness={0.8} />
      </mesh>
      <Mug position={[0.2, 0.99, 0.1]} />
      <mesh position={[-0.25, 0.99, -0.05]} rotation={[0, 0.3, 0]}>
        <boxGeometry args={[0.28, 0.03, 0.38]} />
        <meshStandardMaterial color="#fbf7ef" roughness={0.9} />
      </mesh>
    </group>
  )
}

/** Luminária pendente (cabo + cúpula + lâmpada). */
function PendantLamp({ position, color = '#d9a441' }: { position: Vec3; color?: string }) {
  return (
    <group position={position}>
      <mesh position={[0, 3.1, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 1.3, 6]} />
        <meshStandardMaterial color="#4b4f55" roughness={0.6} />
      </mesh>
      <mesh position={[0, 2.4, 0]} castShadow>
        <coneGeometry args={[0.32, 0.34, 14, 1, true]} />
        <meshStandardMaterial color={color} roughness={0.6} side={2} />
      </mesh>
      <mesh position={[0, 2.28, 0]}>
        <sphereGeometry args={[0.09, 10, 8]} />
        <meshStandardMaterial
          color="#fff2cf"
          emissive="#ffd27a"
          emissiveIntensity={0.8}
        />
      </mesh>
    </group>
  )
}

/** Luminária de pé para o lounge. */
function FloorLamp({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.04, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.24, 0.08, 12]} />
        <meshStandardMaterial color="#4b4f55" roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.85, 0]} castShadow>
        <cylinderGeometry args={[0.025, 0.025, 1.6, 8]} />
        <meshStandardMaterial color="#4b4f55" roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.72, 0]} castShadow>
        <coneGeometry args={[0.26, 0.3, 12, 1, true]} />
        <meshStandardMaterial color="#e8b585" roughness={0.6} side={2} />
      </mesh>
      <mesh position={[0, 1.6, 0]}>
        <sphereGeometry args={[0.07, 10, 8]} />
        <meshStandardMaterial
          color="#fff2cf"
          emissive="#ffd27a"
          emissiveIntensity={0.8}
        />
      </mesh>
    </group>
  )
}

/** Armário alto com impressora em cima. */
function StorageCabinet({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.6, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.6, 1.2, 3.0]} />
        <meshStandardMaterial color="#b0b7bd" roughness={0.6} metalness={0.1} />
        <Edges color="#7d858b" threshold={15} />
      </mesh>
      {/* Portas (frente voltada para -X, lado da sala) */}
      {[-0.75, 0.75].map((z) => (
        <mesh key={z} position={[-0.31, 0.6, z]}>
          <boxGeometry args={[0.02, 1.02, 1.35]} />
          <meshStandardMaterial color="#c3c9ce" roughness={0.6} />
        </mesh>
      ))}
      {[-0.08, 0.08].map((z) => (
        <mesh key={z} position={[-0.34, 0.6, z]}>
          <boxGeometry args={[0.03, 0.16, 0.04]} />
          <meshStandardMaterial color="#7d858b" metalness={0.4} />
        </mesh>
      ))}

      {/* Impressora em cima */}
      <group position={[-0.02, 1.2, 0.35]}>
        <mesh position={[0, 0.18, 0]} castShadow>
          <boxGeometry args={[0.5, 0.36, 0.7]} />
          <meshStandardMaterial color="#e3e7ea" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.37, -0.05]}>
          <boxGeometry args={[0.42, 0.03, 0.5]} />
          <meshStandardMaterial color="#c3c9ce" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.18, 0.36]}>
          <boxGeometry args={[0.32, 0.03, 0.03]} />
          <meshStandardMaterial color="#2f343b" roughness={0.5} />
        </mesh>
        <mesh position={[0.18, 0.3, 0.36]}>
          <boxGeometry args={[0.04, 0.02, 0.02]} />
          <meshStandardMaterial
            color="#7fd1a0"
            emissive="#7fd1a0"
            emissiveIntensity={0.6}
          />
        </mesh>
      </group>
    </group>
  )
}

/** Monta todo o mobiliário do escritório. */
export function Decor() {
  const cafe = ZONES.find((z) => z.id === 'cafe')

  return (
    <group>
      {/* Plantas nos cantos externos */}
      <Plant position={[18.7, 0, -18.7]} />
      <Plant position={[18.7, 0, 18.7]} />
      <Plant position={[-18.7, 0, 18.7]} />
      <Plant position={[-18.7, 0, -18.7]} />

      {/* ---------------------------------------------------------------- */}
      {/* Sala de Reunião (centro -12.5, -12.5)                             */}
      {/* ---------------------------------------------------------------- */}
      <Rug
        position={[-12.5, 0, -12.5]}
        width={10.6}
        depth={7.2}
        color="#cdbce6"
        border="#b09fd0"
      />
      <ConferenceTable position={[-12.5, 0, -12.5]} />
      <Whiteboard position={[-12.5, 1.0, -18.84]} />
      <WallDisplay position={[-12.5, 1.05, -6.14]} rotation={Math.PI} />
      <WallArt position={[-16.2, 1.28, -6.14]} rotation={Math.PI} />
      <WallClock position={[-9.0, 1.38, -6.14]} rotation={Math.PI} />
      <Credenza position={[-18.4, 0, -12.5]} />
      <Plant position={[-17.1, 0, -17.1]} scale={0.85} />
      <PendantLamp position={[-16.0, 0, -12.5]} color="#c9b6ec" />
      <PendantLamp position={[-12.5, 0, -12.5]} color="#c9b6ec" />
      <PendantLamp position={[-9.0, 0, -12.5]} color="#c9b6ec" />

      {/* ---------------------------------------------------------------- */}
      {/* Área de Café (centro 12.5, 12.5)                                  */}
      {/* ---------------------------------------------------------------- */}
      <Rug
        position={[15.6, 0, 16.0]}
        width={5.0}
        depth={3.6}
        color="#e8c9a8"
        border="#c99d72"
      />
      <Counter position={[12.5, 0, 9.4]} width={7.0} depth={1.0} />
      <Counter position={[16.0, 0, 12.05]} width={0.9} depth={4.3} />

      {/* Detalhes do balcão principal */}
      <CoffeeMachine position={[10.0, 0.97, 9.4]} />
      <Grinder position={[11.0, 0.97, 9.4]} />
      <CupStack position={[11.9, 0.97, 9.4]} />
      <PastryStand position={[13.0, 0.97, 9.4]} />
      <Kettle position={[14.0, 0.97, 9.4]} />
      <CupStack position={[15.0, 0.97, 9.4]} />

      {/* Cuba no balcão em L */}
      <Sink position={[16.0, 0.97, 11.2]} />

      {/* Banquetas do balcão */}
      <Stool position={[10.2, 0, 10.55]} height={0.64} />
      <Stool position={[12.5, 0, 10.55]} height={0.64} />
      <Stool position={[14.8, 0, 10.55]} height={0.64} />

      {/* Mesa alta + banquetas */}
      <HighTable position={[9.6, 0, 14.5]} />
      <Stool position={[8.6, 0, 15.3]} height={0.64} />
      <Stool position={[10.6, 0, 15.3]} height={0.64} />

      {/* Cantinho de estar */}
      <Sofa position={[17.0, 0, 16.3]} rotation={-Math.PI / 2} color="#4f8f8b" />
      <CoffeeTable position={[14.6, 0, 16.3]} rotation={Math.PI / 2} />
      <WaterCooler position={[8.2, 0, 17.3]} />
      <Fridge position={[17.4, 0, 8.2]} />
      <SnackCabinet position={[10.7, 0, 17.5]} />

      {/* Luminárias sobre o balcão */}
      <PendantLamp position={[10.5, 0, 9.4]} color="#e8b585" />
      <PendantLamp position={[12.5, 0, 9.4]} color="#e8b585" />
      <PendantLamp position={[14.5, 0, 9.4]} color="#e8b585" />

      {/* Faixa decorativa no piso, na entrada do café */}
      {cafe && (
        <mesh
          position={[cafe.x, 0.045, cafe.z - cafe.depth / 2 + 0.35]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[4.4, 0.06]} />
          <meshBasicMaterial
            color={cafe.accent}
            transparent
            opacity={0.4}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* ---------------------------------------------------------------- */}
      {/* Escritório aberto (canto nordeste)                                */}
      {/* ---------------------------------------------------------------- */}
      <Rug
        position={[13.0, 0, -12.6]}
        width={9.6}
        depth={9.2}
        color="#cdd6c9"
        border="#a9b89b"
        rotation={0}
      />
      <Workstation
        position={[9.6, 0, -15.0]}
        rotation={Math.PI}
        chairColor="#5b8fc9"
      />
      <Workstation
        position={[13.0, 0, -15.0]}
        rotation={Math.PI}
        chairColor="#4f9d8b"
      />
      <Workstation
        position={[16.4, 0, -15.0]}
        rotation={Math.PI}
        chairColor="#8c6cc9"
      />
      <Workstation
        position={[8.0, 0, -10.2]}
        rotation={0}
        chairColor="#d9a441"
      />
      <Workstation
        position={[11.4, 0, -10.2]}
        rotation={0}
        chairColor="#5b8fc9"
      />
      <Workstation
        position={[14.8, 0, -10.2]}
        rotation={0}
        chairColor="#4f9d8b"
      />
      <StorageCabinet position={[17.8, 0, -9.5]} />
      <Plant position={[18.2, 0, -17.4]} scale={0.8} />
      <PendantLamp position={[13.0, 0, -15.0]} color="#b8c6d6" />
      <PendantLamp position={[11.4, 0, -10.2]} color="#b8c6d6" />

      {/* ---------------------------------------------------------------- */}
      {/* Lounge / leitura (canto sudoeste)                                 */}
      {/* ---------------------------------------------------------------- */}
      <Rug
        position={[-13.0, 0, 15.8]}
        width={5.4}
        depth={4.0}
        color="#cfd9c2"
        border="#a9b89b"
      />
      <Sofa position={[-13.0, 0, 16.8]} rotation={Math.PI} color="#b06a4a" />
      <CoffeeTable position={[-13.0, 0, 15.0]} />
      <Armchair position={[-9.5, 0, 15.8]} rotation={-Math.PI / 2} color="#7a9e5a" />
      <Bookshelf position={[-17.7, 0, 12.0]} />
      <FloorLamp position={[-16.5, 0, 16.5]} />
      <Plant position={[-17.2, 0, 14.8]} scale={0.7} />
    </group>
  )
}
