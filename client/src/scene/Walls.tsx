import { Edges } from '@react-three/drei'
import { WALLS } from '../game/world'

/**
 * Renderiza todas as paredes/obstáculos definidos em `WALLS`.
 * Como a mesma lista alimenta a colisão, o visual e o bloqueio ficam
 * sempre sincronizados.
 */
export function Walls() {
  return (
    <group>
      {WALLS.filter((wall) => wall.visible !== false).map((wall, index) => (
        <mesh
          key={index}
          position={[wall.x, wall.height / 2, wall.z]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[wall.width, wall.height, wall.depth]} />
          <meshStandardMaterial
            color={wall.color ?? '#334155'}
            roughness={0.78}
            metalness={0.12}
          />
          <Edges color="#0b1220" threshold={20} />
        </mesh>
      ))}
    </group>
  )
}
