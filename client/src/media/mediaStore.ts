import { create } from 'zustand'

/**
 * ============================================================================
 *  Store de mídia (WebRTC)
 * ============================================================================
 *  Separado do store do jogo porque os objetos `MediaStream` não são
 *  serializáveis e mudam com frequência (novas tracks, fim de chamada etc.).
 * ============================================================================
 */
interface MediaStore {
  /** Stream local (mic + câmera) usado no preview do próprio usuário. */
  localStream: MediaStream | null
  /** Stream de compartilhamento de tela do próprio usuário (se ativo). */
  screenStream: MediaStream | null
  /** Streams remotos indexados pelo id do jogador. */
  remoteStreams: Record<string, MediaStream>
  /** Erros de permissão/dispositivo, exibidos em um toast. */
  error: string | null
  /** true quando o navegador bloqueou o áudio e precisa de um clique. */
  audioBlocked: boolean

  setLocalStream: (stream: MediaStream | null) => void
  setScreenStream: (stream: MediaStream | null) => void
  setRemoteStream: (id: string, stream: MediaStream | null) => void
  removeRemoteStream: (id: string) => void
  setError: (error: string | null) => void
  setAudioBlocked: (blocked: boolean) => void
}

export const useMediaStore = create<MediaStore>((set) => ({
  localStream: null,
  screenStream: null,
  remoteStreams: {},
  error: null,
  audioBlocked: false,

  setLocalStream: (localStream) => set({ localStream }),

  setScreenStream: (screenStream) => set({ screenStream }),

  setRemoteStream: (id, stream) =>
    set((state) => {
      if (stream === null) {
        if (!(id in state.remoteStreams)) return {}
        const remoteStreams = { ...state.remoteStreams }
        delete remoteStreams[id]
        return { remoteStreams }
      }

      if (state.remoteStreams[id] === stream) return {}
      return { remoteStreams: { ...state.remoteStreams, [id]: stream } }
    }),

  removeRemoteStream: (id) =>
    set((state) => {
      if (!(id in state.remoteStreams)) return {}
      const remoteStreams = { ...state.remoteStreams }
      delete remoteStreams[id]
      return { remoteStreams }
    }),

  setError: (error) => set({ error }),
  setAudioBlocked: (audioBlocked) => set({ audioBlocked }),
}))
