import { localState, teleportLocal } from './game/localState'
import { getMediaDebugSnapshot } from './media/webrtc'
import { useGameStore } from './store'

/**
 * ============================================================================
 *  Ajuda de desenvolvimento (apenas em `npm run dev`)
 * ============================================================================
 *  Expõe o store, o estado local e o snapshot de mídia no `window` para
 *  depuração e testes E2E. O bloco é removido do build de produção
 *  (`import.meta.env.DEV` é substituído por `false` em tempo de compilação).
 * ============================================================================
 */
if (import.meta.env.DEV) {
  ;(
    window as unknown as {
      __ECHOCAV__: {
        store: typeof useGameStore
        localState: typeof localState
        teleportLocal: typeof teleportLocal
        media: typeof getMediaDebugSnapshot
      }
    }
  ).__ECHOCAV__ = {
    store: useGameStore,
    localState,
    teleportLocal,
    media: getMediaDebugSnapshot,
  }
}
