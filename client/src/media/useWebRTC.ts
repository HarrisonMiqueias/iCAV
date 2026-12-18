import { useEffect } from 'react'
import { ensureLocalMedia, startWebRTC, syncPeers, teardownMedia } from './webrtc'

/**
 * ============================================================================
 *  Hook que liga o WebRTC enquanto a tela do jogo está montada
 * ============================================================================
 *  - Inicia o ciclo LiveKit junto com a GameView.
 *  - Garante o stream local (mic + câmera).
 *  - Realinha as conexões quando alguém entra/sai.
 *  - Ao desmontar, para as faixas e fecha as conexões (libera a webcam).
 * ============================================================================
 */
export function useWebRTC() {
  useEffect(() => {
    let disposed = false

    const stopSignaling = startWebRTC()

    // `ensureLocalMedia` é idempotente: se a JoinScreen já pediu permissão,
    // retorna o mesmo stream imediatamente.
    void ensureLocalMedia().then(() => {
      if (disposed) return
      syncPeers()
    })

    return () => {
      disposed = true
      stopSignaling()
      teardownMedia()
    }
  }, [])
}
