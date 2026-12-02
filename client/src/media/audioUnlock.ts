import { useMediaStore } from './mediaStore'

/**
 * ============================================================================
 *  Desbloqueio de áudio remoto
 * ============================================================================
 *  Navegadores bloqueiam áudio com som até o usuário interagir com a página.
 *  Registramos os elementos <audio> remotos e, se o `play()` falhar, mostramos
 *  um botão "Ativar áudio" que tenta novamente dentro de um clique (gesto).
 * ============================================================================
 */

const elements = new Set<HTMLAudioElement>()

export function registerRemoteAudio(element: HTMLAudioElement) {
  elements.add(element)
}

export function unregisterRemoteAudio(element: HTMLAudioElement) {
  elements.delete(element)
}

/** Marca que o navegador barrou o áudio (a UI mostra o botão de ativar). */
export function reportAudioBlocked() {
  useMediaStore.getState().setAudioBlocked(true)
}

/** Tenta tocar todos os áudios remotos novamente (chamado por um clique). */
export async function unlockRemoteAudio() {
  let blocked = false

  for (const element of elements) {
    try {
      if (element.paused) await element.play()
    } catch {
      blocked = true
    }
  }

  useMediaStore.getState().setAudioBlocked(blocked)
}
