import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useMediaStore } from '../media/mediaStore'
import { useGameStore } from '../store'
import type { ConnectionReason, PlayerState } from '../types'
import { CloseIcon, CollapseIcon, ExpandIcon } from './Icons'
import { SelfPreview } from './SelfPreview'

/**
 * ============================================================================
 *  Dock de câmeras (própria prévia + jogadores por perto)
 * ============================================================================
 *  Fica no canto inferior esquerdo, acima da barra de controles.
 *
 *  A prévia do próprio jogador fica na base e as câmeras dos outros jogadores
 *  aparecem em cartões logo acima/ao lado dela. Uma câmera remota só entra
 *  aqui quando as duas condições valem:
 *    1. o jogador está com a câmera ligada (`camOn`);
 *    2. ele está na lista de conexões de proximidade/zona (`connections`).
 *
 *  Clicar em qualquer cartão (inclusive a própria prévia) abre a visão
 *  ampliada (`ExpandedCamera`), com botão de tela cheia e fechamento por
 *  Esc/clique no fundo.
 *
 *  O vídeo é sempre `muted`: o áudio remoto é tratado pelo `RemoteAudioMixer`,
 *  que aplica a regra de proximidade separadamente.
 * ============================================================================
 */
export function CameraDock() {
  const selfId = useGameStore((state) => state.selfId)
  // Id do jogador com a câmera ampliada (o próprio id para a prévia local).
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const closeExpanded = useCallback(() => setExpandedId(null), [])

  return (
    <>
      <div className="pointer-events-none fixed bottom-24 left-2 z-20 flex flex-col items-start gap-2 sm:left-4">
        <NearbyCameras onExpand={setExpandedId} />

        {/* No celular a prévia local fica escondida para não cobrir a cena; as
            câmeras de quem está perto continuam visíveis. */}
        <div className="hidden sm:block">
          <SelfPreview onExpand={() => selfId && setExpandedId(selfId)} />
        </div>
      </div>

      {/* Fora do dock (que tem z-index próprio) para ficar acima de todo o HUD. */}
      <ExpandedCamera id={expandedId} onClose={closeExpanded} />
    </>
  )
}

interface NearbyCamerasProps {
  onExpand: (id: string) => void
}

/** Cartões com as câmeras de quem está por perto neste momento. */
function NearbyCameras({ onExpand }: NearbyCamerasProps) {
  const connections = useGameStore((state) => state.connections)
  const remoteStreams = useMediaStore((state) => state.remoteStreams)

  // `useShallow` evita re-renderizar a lista a cada tick de posição (15 Hz):
  // só muda quando entra/sai alguém da proximidade ou a câmera é ligada/desligada.
  const cameras = useGameStore(
    useShallow((state) => {
      const nearby = new Set(state.connections.map((connection) => connection.id))
      return Object.values(state.players)
        .filter(
          (player) =>
            player.id !== state.selfId &&
            player.camOn &&
            nearby.has(player.id)
        )
        .sort((a, b) => a.name.localeCompare(b.name))
    })
  )

  // Motivo da conexão ('near' = raio, 'zone' = mesma zona privada).
  const nearby = useMemo(
    () =>
      new Map(
        connections.map((connection) => [connection.id, connection.reason])
      ),
    [connections]
  )

  if (cameras.length === 0) return null

  return (
    <div
      data-nearby-cameras
      className="flex max-w-[min(82vw,46rem)] flex-wrap items-end gap-2"
    >
      {cameras.map((player) => (
        <RemoteCameraTile
          key={player.id}
          player={player}
          reason={nearby.get(player.id) ?? 'near'}
          stream={remoteStreams[player.id] ?? null}
          onExpand={() => onExpand(player.id)}
        />
      ))}
    </div>
  )
}

interface RemoteCameraTileProps {
  player: PlayerState
  reason: ConnectionReason
  stream: MediaStream | null
  onExpand: () => void
}

/** Miniatura da câmera de um jogador remoto. */
function RemoteCameraTile({
  player,
  reason,
  stream,
  onExpand,
}: RemoteCameraTileProps) {
  // Ref callback: anexa o stream assim que o <video> entra no DOM e mantém o
  // srcObject mesmo quando o componente é remontado.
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

  const showingScreen = player.screenOn

  return (
    <div
      data-nearby-camera={player.id}
      style={{ borderColor: `${player.color}88` }}
      className="group pointer-events-auto w-28 overflow-hidden rounded-xl border bg-white/75 shadow-xl shadow-stone-900/15 backdrop-blur sm:w-36"
    >
      <button
        type="button"
        onClick={onExpand}
        title={`Ampliar câmera de ${player.name}`}
        aria-label={`Ampliar câmera de ${player.name}`}
        className="relative block aspect-[4/3] w-full cursor-pointer bg-stone-200 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500"
      >
        {/* Sempre montado: o srcObject sobrevive a re-renders. */}
        <video
          ref={attachVideo}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover transition duration-200 group-hover:brightness-90 ${stream ? '' : 'opacity-0'}`}
        />

        {!stream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-stone-400">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400/80" />
            <span className="text-[9px]">conectando vídeo</span>
          </div>
        )}

        <span
          className={`absolute left-1 top-1 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-white ${
            showingScreen ? 'bg-amber-600/90' : 'bg-rose-600/90'
          }`}
        >
          <span className="h-1 w-1 rounded-full bg-white" />
          {showingScreen ? 'tela' : 'ao vivo'}
        </span>

        {/* Pista visual de que o cartão abre em tamanho maior. */}
        <span className="absolute bottom-1 right-1 grid h-5 w-5 place-items-center rounded-md bg-stone-950/55 text-white opacity-70 transition group-hover:opacity-100">
          <ExpandIcon className="h-3 w-3" />
        </span>
      </button>

      <div className="flex items-center justify-between gap-1 px-1.5 py-1">
        <span className="truncate text-[10px] font-semibold text-stone-800">
          {player.name}
        </span>
        <span className="shrink-0 text-[8px] font-bold uppercase tracking-wide text-emerald-600">
          {reason === 'zone' ? 'zona' : 'perto'}
        </span>
      </div>
    </div>
  )
}

interface ExpandedCameraProps {
  /** Id do jogador (o próprio `selfId` abre a prévia local). */
  id: string | null
  onClose: () => void
}

/**
 * Visão ampliada de uma câmera (ou tela) do dock.
 *
 * O painel reutiliza o mesmo `MediaStream` do cartão pequeno — vários
 * elementos `<video>` podem compartilhar o mesmo `srcObject`. Fecha sozinho
 * quando o jogador sai da proximidade, desliga a câmera ou a prévia local
 * deixa de existir.
 */
function ExpandedCamera({ id, onClose }: ExpandedCameraProps) {
  const player = useGameStore((state) => (id ? state.players[id] : undefined))
  const selfId = useGameStore((state) => state.selfId)
  const nearbyIds = useGameStore(
    useShallow((state) =>
      state.connections.map((connection) => connection.id)
    )
  )
  const remoteStream = useMediaStore((state) =>
    id && id !== selfId ? state.remoteStreams[id] ?? null : null
  )
  const localStream = useMediaStore((state) => state.localStream)
  const screenStream = useMediaStore((state) => state.screenStream)
  const screenOn = useGameStore((state) => state.screenOn)

  const [isFullscreen, setIsFullscreen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)

  const isSelf = Boolean(id && id === selfId)
  const showingScreen = isSelf
    ? screenOn && Boolean(screenStream)
    : Boolean(player?.screenOn)

  // O cartão local mostra a tela enquanto compartilha; senão, a câmera.
  const stream = isSelf
    ? showingScreen
      ? screenStream
      : localStream
    : remoteStream

  // Continua valendo? (evita painel "fantasma" quando o cartão desaparece)
  const available =
    id !== null &&
    player !== undefined &&
    (isSelf
      ? Boolean(localStream || screenStream)
      : player.camOn && nearbyIds.includes(id))

  // Ref callback: anexa o stream assim que o <video> entra no DOM.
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

  // Sai do fullscreen e libera o listener ao fechar (ou trocar de câmera).
  useEffect(() => {
    setIsFullscreen(Boolean(document.fullscreenElement))
    return () => {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {})
      }
    }
  }, [id])

  // Sincroniza o botão com a Fullscreen API (Esc também sai).
  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // Fecha com Esc.
  useEffect(() => {
    if (!id) return
    const onKeyDown = (event: KeyboardEvent) => {
      // Em tela cheia o Esc só sai da tela cheia (comportamento do navegador).
      if (event.key === 'Escape' && !document.fullscreenElement) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [id, onClose])

  // Fecha quando o cartão de origem deixa de existir.
  useEffect(() => {
    if (id && !available) onClose()
  }, [id, available, onClose])

  const toggleFullscreen = () => {
    const element = panelRef.current
    if (!element) return

    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {})
      return
    }
    if (element.requestFullscreen) {
      void element.requestFullscreen().catch(() => {})
    }
  }

  if (!id || !player || !available) return null

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      {/* Fundo escurecido: clique fora fecha. */}
      <div
        className="absolute inset-0 bg-stone-950/60 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Câmera de ${player.name} ampliada`}
        className={
          isFullscreen
            ? 'relative flex h-screen w-screen flex-col bg-black'
            : 'relative flex max-h-[92vh] w-[min(94vw,1100px)] flex-col overflow-hidden rounded-2xl border border-white/20 bg-stone-950/95 shadow-2xl shadow-stone-950/50'
        }
      >
        <header className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-stone-900/95 px-3 py-2 text-white">
          <span
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
              showingScreen ? 'bg-amber-600/90' : 'bg-rose-600/90'
            }`}
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            {showingScreen ? 'tela' : 'ao vivo'}
          </span>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: player.color }}
            />
            <span className="truncate text-sm font-semibold">
              {isSelf ? `${player.name} (você)` : player.name}
            </span>
            <span className="hidden truncate text-[10px] text-white/45 lg:inline">
              {isSelf
                ? 'sua prévia'
                : 'visível só para quem está por perto'}
            </span>
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/10 text-white/80 transition hover:bg-white/20 hover:text-white"
          >
            {isFullscreen ? (
              <CollapseIcon className="h-4 w-4" />
            ) : (
              <ExpandIcon className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Fechar câmera ampliada"
            aria-label="Fechar câmera ampliada"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/10 text-white/80 transition hover:bg-rose-500/80 hover:text-white"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </header>

        <div
          data-expanded-camera={player.id}
          className={
            isFullscreen
              ? 'relative flex min-h-0 flex-1 items-center justify-center bg-black'
              : `relative max-h-[78vh] w-full bg-black ${
                  showingScreen ? 'aspect-video' : 'aspect-[4/3]'
                }`
          }
        >
          {/* Sempre montado: o srcObject sobrevive aos re-renders. */}
          <video
            ref={attachVideo}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-contain ${
              isSelf && !showingScreen ? '-scale-x-100' : ''
            }`}
          />

          {!stream && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-xs text-white/60">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
              conectando vídeo…
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
