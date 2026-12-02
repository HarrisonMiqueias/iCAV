import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'

/**
 * Ajusta o zoom da câmera ortográfica de acordo com o tamanho da janela.
 * Assim o escritório inteiro (20x20) fica visível em telas grandes e
 * continua utilizável em notebooks.
 */
export function CameraRig() {
  const camera = useThree((state) => state.camera)
  const width = useThree((state) => state.size.width)
  const height = useThree((state) => state.size.height)

  useEffect(() => {
    if (!(camera instanceof THREE.OrthographicCamera)) return

    // 27 e 22 são "margens" generosas ao redor do piso de 20x20.
    const zoom = Math.min(width / 27, height / 22)

    // 1 unidade do mundo ≈ N pixels
    camera.zoom = THREE.MathUtils.clamp(zoom, 20, 72)
    camera.updateProjectionMatrix()
  }, [camera, width, height])

  return null
}
