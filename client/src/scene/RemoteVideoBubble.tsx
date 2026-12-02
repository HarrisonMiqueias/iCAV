import { useCallback } from 'react'
import { Html } from '@react-three/drei'
import { useMediaStore } from '../media/mediaStore'

interface RemoteVideoBubbleProps {
  /** Id do socket do jogador remoto (chave do stream no media store). */
  id: string
  /** Cor do avatar, usada para destacar a borda do cartão. */
  color: string
  camOn: boolean
}

/**
 * ============================================================================
 *  Bolha de vídeo sobre o avatar remoto
 * ============================================================================
 *  Usa o `<Html>` do drei para posicionar um <video> real acima da cabeça.
 *  O áudio NÃO sai daqui (o vídeo é `muted`): quem cuida do som é o
 *  `RemoteAudioMixer`, que aplica a regra de proximidade/zona.
 *
 *  Quando a câmera do outro está desligada, não renderizamos nada — a etiqueta
 *  de nome já mostra o aviso "sem câmera".
 * ============================================================================
 */
export function RemoteVideoBubble({
  id,
  color,
  camOn,
}: RemoteVideoBubbleProps) {
  const stream = useMediaStore((state) => state.remoteStreams[id])

  // Ref callback: anexa o stream assim que o <video> entra no DOM. Usar ref
  // (e não só useEffect) evita uma condição de corrida com o portal do <Html>.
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

  if (!camOn) return null

  return (
    <Html
      position={[0, 3.45, 0]}
      center
      zIndexRange={[18, 4]}
      style={{ pointerEvents: 'none', userSelect: 'none' }}
    >
      <div
        data-video-bubble={id}
        style={{ borderColor: `${color}66` }}
        className="w-[132px] overflow-hidden rounded-xl border bg-stone-900/90 shadow-xl shadow-stone-900/30 backdrop-blur-sm"
      >
        <div className="relative aspect-[4/3] bg-stone-900">
          {/* O <video> fica sempre montado para o srcObject sobreviver a re-renders. */}
          <video
            ref={attachVideo}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover ${stream ? '' : 'opacity-0'}`}
          />

          {!stream && (
            <div className="absolute inset-0 flex items-center justify-center gap-1.5 text-[10px] text-stone-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400/80" />
              conectando vídeo
            </div>
          )}

          <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-rose-600/90 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-white">
            <span className="h-1 w-1 rounded-full bg-white" />
            ao vivo
          </span>
        </div>
      </div>
    </Html>
  )
}
