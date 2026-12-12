import { useCallback } from 'react'
import { useMediaStore } from '../media/mediaStore'
import { useGameStore } from '../store'
import { CamOffIcon, ExpandIcon } from './Icons'

interface SelfPreviewProps {
  /** Abre a visão ampliada da própria câmera (ou tela). */
  onExpand?: () => void
}

/**
 * ============================================================================
 *  Prévia da própria câmera / tela
 * ============================================================================
 *  O posicionamento fica a cargo do `CameraDock` (canto inferior esquerdo,
 *  acima da barra de controles). O vídeo da câmera é espelhado (como um
 *  espelho) e sempre mudo — o microfone local não deve voltar pelos
 *  alto-falantes. Quando o jogador compartilha a tela, a prévia passa a
 *  mostrar a tela (sem espelhar).
 *
 *  Clicar na prévia abre a visão ampliada (`ExpandedCamera` no `CameraDock`).
 * ============================================================================
 */
export function SelfPreview({ onExpand }: SelfPreviewProps) {
  const localStream = useMediaStore((state) => state.localStream)
  const screenStream = useMediaStore((state) => state.screenStream)
  const camOn = useGameStore((state) => state.camOn)
  const screenOn = useGameStore((state) => state.screenOn)
  const self = useGameStore((state) =>
    state.selfId ? state.players[state.selfId] : undefined
  )

  // Enquanto compartilha, a prévia mostra a tela; senão, a câmera.
  const showingScreen = screenOn && Boolean(screenStream)
  const stream = showingScreen ? screenStream : localStream

  // Ref callback: garante o srcObject mesmo se o <video> for remontado ao
  // ligar/desligar a câmera ou a tela.
  const attachVideo = useCallback(
    (element: HTMLVideoElement | null) => {
      if (!element) return

      if (element.srcObject !== (stream ?? null)) {
        element.srcObject = stream ?? null
      }
      if (stream) element.play().catch(() => {})
    },
    [stream]
  )

  // Sem stream não há prévia (o aviso de permissão aparece no MediaNotice).
  if (!stream) return null

  const hasVideo = stream.getVideoTracks().some((track) => track.readyState === 'live')
  const showVideo = showingScreen || (hasVideo && camOn)
  const name = self?.name ?? 'Você'

  return (
    <div
      data-self-preview
      className={`group pointer-events-auto overflow-hidden rounded-xl border border-white/70 bg-white/75 shadow-xl shadow-stone-900/15 backdrop-blur ${
        showingScreen ? 'w-64' : 'w-44'
      }`}
    >
      <button
        type="button"
        onClick={onExpand}
        title="Ampliar minha câmera"
        aria-label="Ampliar minha câmera"
        className={`relative block w-full cursor-pointer bg-stone-200 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500 ${
          showingScreen ? 'aspect-video' : 'aspect-[4/3]'
        }`}
      >
        {/* Sempre montado: o srcObject sobrevive a re-renders e ao toggle. */}
        <video
          ref={attachVideo}
          autoPlay
          playsInline
          muted
          className={`h-full w-full transition duration-200 group-hover:brightness-90 ${
            showingScreen ? 'object-contain' : '-scale-x-100 object-cover'
          } ${showVideo ? '' : 'opacity-0'}`}
        />

        {!showVideo && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-stone-400">
            <CamOffIcon className="h-5 w-5" />
            <span className="text-[10px]">câmera desligada</span>
          </div>
        )}

        <span className="absolute left-1.5 top-1.5 rounded-full bg-white/85 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-stone-600">
          você
        </span>

        {/* Pista visual de que a prévia abre em tamanho maior. */}
        <span className="absolute bottom-1 right-1 grid h-5 w-5 place-items-center rounded-md bg-stone-950/55 text-white opacity-70 transition group-hover:opacity-100">
          <ExpandIcon className="h-3 w-3" />
        </span>
      </button>

      <div className="flex items-center justify-between gap-2 px-2 py-1">
        <span className="truncate text-[10px] font-semibold text-stone-800">
          {name}
        </span>
        {showingScreen ? (
          <span className="shrink-0 text-[8px] uppercase tracking-wide text-amber-600">
            compartilhando tela
          </span>
        ) : showVideo ? (
          <span className="shrink-0 text-[8px] uppercase tracking-wide text-emerald-600">
            ao vivo
          </span>
        ) : (
          <span className="shrink-0 text-[8px] uppercase tracking-wide text-stone-400">
            sem vídeo
          </span>
        )}
      </div>
    </div>
  )
}
