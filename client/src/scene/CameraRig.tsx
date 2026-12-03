import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { FLOOR_SIZE } from '../game/world'

/**
 * Ajusta o zoom da câmera ortográfica de acordo com o tamanho da janela.
 * Assim o escritório inteiro (40x40) fica visível em telas grandes e
 * continua utilizável em notebooks.
 */
export function CameraRig() {
  const camera = useThree((state) => state.camera)
  const width = useThree((state) => state.size.width)
  const height = useThree((state) => state.size.height)

  useEffect(() => {
    if (!(camera instanceof THREE.OrthographicCamera)) return

    // Margens generosas ao redor do piso: 7 unidades no eixo X e 2 no eixo Z.
    const zoom = Math.min(
      width / (FLOOR_SIZE + 7),
      height / (FLOOR_SIZE + 2)
    )

    // 1 unidade do mundo ≈ N pixels
    camera.zoom = THREE.MathUtils.clamp(zoom, 10, 72)
    camera.updateProjectionMatrix()
  }, [camera, width, height])

  return null
}
