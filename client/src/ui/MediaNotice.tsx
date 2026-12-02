import { unlockRemoteAudio } from '../media/audioUnlock'
import { useMediaStore } from '../media/mediaStore'
import { CloseIcon, SignalIcon } from './Icons'

/**
 * ============================================================================
 *  Avisos de mídia
 * ============================================================================
 *  1. Áudio bloqueado pelo navegador → botão "Ativar áudio" (precisa de gesto).
 *  2. Erro de permissão/dispositivo → mensagem explicativa dispensável.
 * ============================================================================
 */
export function MediaNotice() {
  const error = useMediaStore((state) => state.error)
  const audioBlocked = useMediaStore((state) => state.audioBlocked)
  const setError = useMediaStore((state) => state.setError)

  if (!error && !audioBlocked) return null

  return (
    <div className="pointer-events-none fixed bottom-24 left-1/2 z-40 flex w-[min(430px,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2">
      {audioBlocked && (
        <button
          type="button"
          onClick={() => void unlockRemoteAudio()}
          className="pointer-events-auto flex items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-[11px] font-semibold text-amber-800 shadow-lg shadow-stone-900/10 backdrop-blur transition hover:bg-amber-100"
        >
          <SignalIcon className="h-3.5 w-3.5" />
          O navegador bloqueou o áudio da sala. Clique para ativar.
        </button>
      )}

      {error && (
        <div className="pointer-events-auto flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[11px] leading-relaxed text-rose-700 shadow-lg shadow-stone-900/10 backdrop-blur">
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Fechar aviso de mídia"
            className="mt-0.5 shrink-0 rounded p-0.5 text-rose-400 transition hover:bg-rose-100 hover:text-rose-600"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
