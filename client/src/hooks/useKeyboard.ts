import { useEffect, useRef } from 'react'
import { tryHitNearbyPlayer } from '../game/knock'
import { localState } from '../game/localState'
import { requestPoop } from '../game/poop'
import { toggleSeat } from '../game/seating'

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

      // F senta no assento livre mais próximo ou levanta do atual.
      if (event.code === 'KeyF' && !event.repeat) {
        event.preventDefault()
        toggleSeat()
        return
      }

      // G bate no jogador mais próximo (se estiver no alcance curto).
      if (event.code === 'KeyG' && !event.repeat) {
        event.preventDefault()
        tryHitNearbyPlayer()
        return
      }

      // Shift + Y agacha e deixa um bolo no chão por 20 segundos.
      if (event.code === 'KeyY' && event.shiftKey && !event.repeat) {
        event.preventDefault()
        requestPoop()
        return
      }

      keys.current.add(event.code)

      // Movimento manual tem prioridade sobre o destino do clique e levanta
      // o jogador caso ele esteja sentado.
      if (MOVE_KEYS.has(event.code)) {
        localState.target = null
        if (localState.seatId) {
          toggleSeat()
        }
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
