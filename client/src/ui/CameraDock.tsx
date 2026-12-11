import { useCallback, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useMediaStore } from '../media/mediaStore'
import { useGameStore } from '../store'
import type { ConnectionReason, PlayerState } from '../types'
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
 *  O vídeo é sempre `muted`: o áudio remoto é tratado pelo `RemoteAudioMixer`,
 *  que aplica a regra de proximidade separadamente.
 * ============================================================================
 */
export function CameraDock() {
  return (
    <div className="pointer-events-none fixed bottom-24 left-2 z-20 flex flex-col items-start gap-2 sm:left-4">
      <NearbyCameras />

      {/* No celular a prévia local fica escondida para não cobrir a cena; as
          câmeras de quem está perto continuam visíveis. */}
      <div className="hidden sm:block">
        <SelfPreview />
      </div>
    </div>
  )
}

/** Cartões com as câmeras de quem está por perto neste momento. */
function NearbyCameras() {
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
        />
      ))}
    </div>
  )
}

interface RemoteCameraTileProps {
  player: PlayerState
  reason: ConnectionReason
  stream: MediaStream | null
}

/** Miniatura da câmera de um jogador remoto. */
function RemoteCameraTile({ player, reason, stream }: RemoteCameraTileProps) {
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
      className="w-28 overflow-hidden rounded-xl border bg-white/75 shadow-xl shadow-stone-900/15 backdrop-blur sm:w-36"
    >
      <div className="relative aspect-[4/3] bg-stone-200">
        {/* Sempre montado: o srcObject sobrevive a re-renders. */}
        <video
          ref={attachVideo}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover ${stream ? '' : 'opacity-0'}`}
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
      </div>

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
