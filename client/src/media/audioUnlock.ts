import { useMediaStore } from './mediaStore'

/**
 * ============================================================================
 *  Desbloqueio de áudio remoto
 * ============================================================================
 *  Navegadores bloqueiam áudio com som até o usuário interagir com a página.
 *  Registramos os elementos <audio> remotos e, se o `play()` falhar, mostramos
 *  um botão "Ativar áudio" que tenta novamente dentro de um clique (gesto).
 *
 *  Importante: só tratamos como bloqueio o erro `NotAllowedError`. O
 *  `AbortError` é comum quando o stream/elemento é trocado no meio do
 *  `play()` e NÃO significa que o navegador bloqueou o som — antes ele
 *  fazia o aviso aparecer (e ficar preso) mesmo com o áudio funcionando.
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

/** O áudio voltou a tocar de verdade: o aviso pode sumir. */
export function reportAudioPlaying() {
  const store = useMediaStore.getState()
  if (store.audioBlocked) store.setAudioBlocked(false)
}

/** Tenta tocar todos os áudios remotos novamente (chamado por um clique). */
export async function unlockRemoteAudio() {
  let blocked = false

  for (const element of elements) {
    try {
      if (element.paused) await element.play()
    } catch (error) {
      // Só é bloqueio real de autoplay; erros de interrupção são ignorados.
      if ((error as { name?: string } | null)?.name === 'NotAllowedError') {
        blocked = true
      }
    }
  }

  useMediaStore.getState().setAudioBlocked(blocked)
}

/**
 * Qualquer gesto do usuário tenta liberar o áudio novamente.
 * Assim o aviso some sozinho depois de um clique/tecla, sem o usuário
 * precisar acertar exatamente o botão.
 */
if (typeof window !== 'undefined') {
  const unlock = () => {
    void unlockRemoteAudio()
  }
  window.addEventListener('pointerdown', unlock, { passive: true })
  window.addEventListener('keydown', unlock)
}
