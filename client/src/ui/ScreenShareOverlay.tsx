import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMediaStore } from '../media/mediaStore'
import { useGameStore } from '../store'
import { CloseIcon, CollapseIcon, ExpandIcon, ScreenIcon } from './Icons'

/**
 * ============================================================================
 *  Tela compartilhada (visão ampliada)
 * ============================================================================
 *  Quando um jogador que está na área de proximidade/zona compartilha a tela,
 *  abrimos um painel grande (estilo "tela cheia") em vez de mostrar só o
 *  cartão pequeno no dock de câmeras.
 *
 *  Regras:
 *   - só aparece para quem recebeu a tela (mesma lista `connections` usada
 *     pelo áudio/vídeo por proximidade);
 *   - pode ser minimizado (fecha o painel, mas o compartilhamento continua);
 *   - o botão de expandir usa a Fullscreen API do navegador;
 *   - o som NÃO sai daqui: o áudio remoto é tratado pelo `RemoteAudioMixer`.
 * ============================================================================
 */
export function ScreenShareOverlay() {
  const players = useGameStore((state) => state.players)
  const connections = useGameStore((state) => state.connections)
  const selfId = useGameStore((state) => state.selfId)
  const remoteStreams = useMediaStore((state) => state.remoteStreams)

  const [dismissed, setDismissed] = useState<Record<string, boolean>>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)

  // Quem está por perto agora (mesma regra do áudio/vídeo por proximidade).
  const nearby = useMemo(
    () => new Set(connections.map((connection) => connection.id)),
    [connections]
  )

  // Jogadores próximos que estão compartilhando a tela.
  const sharers = useMemo(
    () =>
      Object.values(players).filter(
        (player) =>
          player.id !== selfId && player.screenOn && nearby.has(player.id)
      ),
    [players, nearby, selfId]
  )

  const sharerSignature = sharers
    .map((player) => player.id)
    .sort()
    .join('|')

  // Quando alguém para de compartilhar, esquece o "minimizado" dele; assim o
  // painel volta a abrir sozinho no próximo compartilhamento.
  useEffect(() => {
    setDismissed((current) => {
      const valid = new Set(sharers.map((player) => player.id))
      let changed = false
      const next: Record<string, boolean> = {}
      for (const [id, value] of Object.entries(current)) {
        if (valid.has(id)) next[id] = value
        else changed = true
      }
      return changed ? next : current
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharerSignature])

  // Mantém a seleção válida quando o jogador selecionado sai da lista.
  useEffect(() => {
    setSelectedId((current) =>
      current && sharers.some((player) => player.id === current)
        ? current
        : null
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharerSignature])

  // Sincroniza o estado do botão com a Fullscreen API (Esc também sai).
  useEffect(() => {
    const onChange = () =>
      setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const visible = sharers.filter((player) => !dismissed[player.id])
  const active =
    visible.find((player) => player.id === selectedId) ?? visible[0] ?? null
  const stream = active ? remoteStreams[active.id] ?? null : null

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

  // Se o painel sumir (parou de compartilhar / minimizou), sai do fullscreen.
  useEffect(() => {
    if (!active && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {})
    }
  }, [active])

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

  // Sem painel aberto, mas com alguém compartilhando minimizado: botão
  // discreto para reabrir.
  if (!active) {
    if (sharers.length === 0) return null

    return (
      <div className="pointer-events-none fixed bottom-24 left-1/2 z-30 -translate-x-1/2">
        <button
          type="button"
          onClick={() => {
            setDismissed({})
            setSelectedId(sharers[0].id)
          }}
          className="pointer-events-auto flex max-w-[min(92vw,420px)] items-center gap-2 rounded-full border border-amber-300 bg-amber-50/95 px-4 py-2 text-xs font-semibold text-amber-900 shadow-lg shadow-stone-900/20 backdrop-blur transition hover:bg-amber-100"
        >
          <ScreenIcon className="h-4 w-4 shrink-0" />
          <span className="truncate">
            Ver tela de {sharers.length > 1 ? `${sharers.length} pessoas` : sharers[0].name}
          </span>
        </button>
      </div>
    )
  }

  return (
    <div
      className={`fixed inset-0 z-40 flex items-center justify-center ${
        isFullscreen ? '' : 'p-3 sm:p-6'
      }`}
    >
      {/* Fundo escurecido: foca a atenção na tela compartilhada. */}
      {!isFullscreen && (
        <div className="absolute inset-0 bg-stone-950/55 backdrop-blur-sm" />
      )}

      <div
        ref={panelRef}
        className={
          isFullscreen
            ? 'relative flex h-screen w-screen flex-col bg-black'
            : 'relative flex max-h-[90vh] w-[min(94vw,1180px)] flex-col overflow-hidden rounded-2xl border border-white/20 bg-stone-950/95 shadow-2xl shadow-stone-950/50'
        }
      >
        <header className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-stone-900/95 px-3 py-2 text-white">
          <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-rose-600/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            ao vivo
          </span>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <ScreenIcon className="hidden h-4 w-4 shrink-0 text-white/60 sm:block" />
            <span className="truncate text-sm font-semibold">
              Tela de {active.name}
            </span>
            <span className="hidden truncate text-[10px] text-white/45 lg:inline">
              visível só para quem está por perto
            </span>
          </div>

          {/* Várias pessoas compartilhando: alterna entre elas. */}
          {sharers.length > 1 && (
            <div className="flex max-w-full items-center gap-1 overflow-x-auto">
              {sharers.map((player) => (
                <button
                  key={player.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(player.id)
                    setDismissed((current) => {
                      const next = { ...current }
                      delete next[player.id]
                      return next
                    })
                  }}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                    player.id === active.id
                      ? 'bg-white text-stone-900'
                      : 'bg-white/10 text-white/75 hover:bg-white/20'
                  }`}
                >
                  {player.name}
                </button>
              ))}
            </div>
          )}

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
            onClick={() =>
              setDismissed((current) => ({ ...current, [active.id]: true }))
            }
            title="Minimizar tela compartilhada"
            aria-label="Minimizar tela compartilhada"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/10 text-white/80 transition hover:bg-rose-500/80 hover:text-white"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </header>

        <div
          data-screen-viewer={active.id}
          className={
            isFullscreen
              ? 'relative min-h-0 flex-1 bg-black'
              : 'relative aspect-video max-h-[78vh] w-full bg-black'
          }
        >
          {/* Sempre montado: o srcObject sobrevive aos re-renders. */}
          <video
            ref={attachVideo}
            autoPlay
            playsInline
            muted
            className="h-full w-full object-contain"
          />

          {!stream && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-xs text-white/60">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
              conectando tela…
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
