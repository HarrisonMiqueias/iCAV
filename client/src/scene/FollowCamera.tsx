import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { localState } from '../game/localState'

/** Interface mínima do OrbitControls que usamos aqui. */
interface FollowControls {
  target: THREE.Vector3
}

/**
 * ============================================================================
 *  Câmera de acompanhamento
 * ============================================================================
 *  O ângulo isométrico e o zoom continuam fixos, mas o alvo da câmera (e a
 *  própria câmera) deslizam junto com o jogador local. Assim o piso continua
 *  parado no mundo e o avatar nunca sai da tela quando a câmera é aproximada.
 *
 *  A suavização é exponencial e independe do framerate. Como o deslocamento
 *  é aplicado igualmente ao alvo e à câmera, o ângulo de visão não muda.
 * ============================================================================
 */
export function FollowCamera() {
  const camera = useThree((state) => state.camera)
  const controls = useThree((state) => state.controls) as FollowControls | null

  useFrame((_, delta) => {
    if (!controls) return

    const dt = Math.min(delta, 0.05)
    // 1 - e^(-k*dt): converge suave e estável em qualquer framerate.
    const smoothing = 1 - Math.exp(-9 * dt)

    const dx = (localState.x - controls.target.x) * smoothing
    const dz = (localState.z - controls.target.z) * smoothing

    controls.target.x += dx
    controls.target.z += dz
    camera.position.x += dx
    camera.position.z += dz
  })

  return null
}
