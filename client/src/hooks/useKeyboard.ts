import { useEffect, useRef } from 'react'
import { localState } from '../game/localState'

const MOVE_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
])

/**
 * ============================================================================
 *  Teclado
 * ============================================================================
 *  Retorna uma ref com o Set de teclas pressionadas. Usamos ref (e não state)
 *  para não re-renderizar o React a cada tecla — o player local lê o Set
 *  dentro do useFrame.
 *
 *  Detalhes importantes:
 *   - Ignora eventos quando o foco está em INPUT/TEXTAREA (chat).
 *   - Impede o scroll da página com as setas e a barra de espaço.
 *   - Ao apertar uma tecla de movimento, cancela o destino de clique.
 * ============================================================================
 */
export function useKeyboard() {
  const keys = useRef<Set<string>>(new Set())

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const tagName = target?.tagName
      if (tagName === 'INPUT' || tagName === 'TEXTAREA' || target?.isContentEditable) {
        return
      }

      if (
        event.code === 'ArrowUp' ||
        event.code === 'ArrowDown' ||
        event.code === 'ArrowLeft' ||
        event.code === 'ArrowRight' ||
        event.code === 'Space'
      ) {
        event.preventDefault()
      }

      keys.current.add(event.code)

      // Movimento manual tem prioridade sobre o destino do clique.
      if (MOVE_KEYS.has(event.code)) {
        localState.target = null
      }
    }

    const handleKeyUp = (event: KeyboardEvent) => {
      keys.current.delete(event.code)
    }

    // Se a janela perde o foco, "solta" todas as teclas (evita personagem
    // andando sozinho após Alt+Tab).
    const handleBlur = () => keys.current.clear()

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [])

  return keys
}
