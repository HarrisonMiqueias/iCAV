import { useCallback } from 'react'
import { useMediaStore } from '../media/mediaStore'
import { useGameStore } from '../store'
import { CamOffIcon } from './Icons'

/**
 * ============================================================================
 *  Prévia da própria câmera
 * ============================================================================
 *  Fica no canto inferior esquerdo, acima da barra de controles. O vídeo é
 *  espelhado (como um espelho) e sempre mudo — o microfone local não deve
 *  voltar pelos alto-falantes.
 * ============================================================================
 */
export function SelfPreview() {
  const localStream = useMediaStore((state) => state.localStream)
  const camOn = useGameStore((state) => state.camOn)
  const self = useGameStore((state) =>
    state.selfId ? state.players[state.selfId] : undefined
  )

  // Ref callback: garante o srcObject mesmo se o <video> for remontado ao
  // ligar/desligar a câmera.
  const attachVideo = useCallback(
    (element: HTMLVideoElement | null) => {
      if (!element) return

      if (element.srcObject !== localStream) {
        element.srcObject = localStream
      }
      if (localStream) element.play().catch(() => {})
    },
    [localStream]
  )

  // Sem stream não há prévia (o aviso de permissão aparece no MediaNotice).
  if (!localStream) return null

  const hasVideo = localStream.getVideoTracks().length > 0
  const showVideo = hasVideo && camOn
  const name = self?.name ?? 'Você'

  return (
    <div
      data-self-preview
      className="pointer-events-none fixed bottom-24 left-4 z-20 hidden w-44 overflow-hidden rounded-xl border border-white/10 bg-slate-950/80 shadow-xl shadow-black/40 backdrop-blur sm:block"
    >
      <div className="relative aspect-[4/3] bg-slate-900">
        {/* Sempre montado: o srcObject sobrevive a re-renders e ao toggle. */}
        <video
          ref={attachVideo}
          autoPlay
          playsInline
          muted
          className={`h-full w-full -scale-x-100 object-cover ${
            showVideo ? '' : 'opacity-0'
          }`}
        />

        {!showVideo && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-slate-500">
            <CamOffIcon className="h-5 w-5" />
            <span className="text-[10px]">câmera desligada</span>
          </div>
        )}

        <span className="absolute left-1.5 top-1.5 rounded-full bg-slate-950/80 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-slate-300">
          você
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 px-2 py-1">
        <span className="truncate text-[10px] font-semibold text-slate-200">
          {name}
        </span>
        {showVideo ? (
          <span className="shrink-0 text-[8px] uppercase tracking-wide text-emerald-400">
            ao vivo
          </span>
        ) : (
          <span className="shrink-0 text-[8px] uppercase tracking-wide text-slate-500">
            sem vídeo
          </span>
        )}
      </div>
    </div>
  )
}
