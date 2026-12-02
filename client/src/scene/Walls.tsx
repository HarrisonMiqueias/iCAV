import { Edges } from '@react-three/drei'
import * as THREE from 'three'
import { WALLS } from '../game/world'

/**
 * Escurece levemente a cor da parede para desenhar o contorno.
 * Assim cada parede ganha um traço harmonioso com a própria cor, em vez
 * do contorno quase preto que deixava o cenário com cara de "robô".
 */
function edgeColor(color: string | undefined) {
  const base = new THREE.Color(color ?? '#e6ddf7')
  return `#${base.offsetHSL(0, 0.02, -0.22).getHexString()}`
}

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
            color={wall.color ?? '#e6ddf7'}
            roughness={0.88}
            metalness={0}
          />
          <Edges color={edgeColor(wall.color)} threshold={20} />
        </mesh>
      ))}
    </group>
  )
}
