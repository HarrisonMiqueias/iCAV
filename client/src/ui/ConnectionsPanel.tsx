import {
  resolvePlayerVolume,
  useMediaStore,
} from '../media/mediaStore'
import { useGameStore } from '../store'
import { SignalIcon, VolumeIcon, VolumeOffIcon } from './Icons'

/**
 * ============================================================================
 *  Painel "Conectado com"
 * ============================================================================
 *  Flutua no topo central sempre que o jogador local está:
 *   - dentro do raio de proximidade de alguém; ou
 *   - na mesma zona privada de alguém (mesmo que longe).
 *
 *  É o feedback visual principal da regra "voz por zonas": o áudio remoto
 *  só é liberado para quem aparece nesta lista.
 *
 *  Cada linha também tem o volume individual daquele jogador. O volume
 *  efetivo é o volume geral (painel "Áudio") multiplicado por este valor.
 *  O ajuste é salvo pelo nome, então continua valendo nas próximas sessões.
 * ============================================================================
 */
export function ConnectionsPanel() {
  const connections = useGameStore((state) => state.connections)
  const playerVolumes = useMediaStore((state) => state.playerVolumes)
  const playerVolumesByName = useMediaStore(
    (state) => state.playerVolumesByName
  )
  const setPlayerVolume = useMediaStore((state) => state.setPlayerVolume)

  if (connections.length === 0) return null

  return (
    <div className="pointer-events-none fixed left-1/2 top-4 z-20 w-[min(300px,calc(100vw-8rem))] -translate-x-1/2 animate-fade-in">
      <div className="glass pointer-events-auto px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-700">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Conectado com
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] text-stone-400">
            <SignalIcon className="h-3 w-3" />
            {connections.length}
          </span>
        </div>

        <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1">
          {connections.map((connection) => {
            const percent = Math.round(
              resolvePlayerVolume(
                playerVolumes,
                playerVolumesByName,
                connection.id,
                connection.name
              ) * 100
            )
            const muted = percent === 0

            return (
              <li
                key={connection.id}
                className="rounded-lg bg-emerald-50/80 px-2 py-1.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-stone-800">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 shadow-[0_0_6px_1px_rgba(16,185,129,0.35)]" />
                    <span className="truncate">{connection.name}</span>
                  </span>
                  <span className="shrink-0 text-[9px] uppercase tracking-wide text-stone-500">
                    {connection.reason === 'near' ? 'perto' : 'mesma zona'}
                    <span className="ml-1 normal-case text-stone-400">
                      · {connection.detail}
                    </span>
                  </span>
                </div>

                <div className="mt-1 flex items-center gap-2">
                  {muted ? (
                    <VolumeOffIcon className="h-3 w-3 shrink-0 text-rose-400" />
                  ) : (
                    <VolumeIcon className="h-3 w-3 shrink-0 text-emerald-600" />
                  )}
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={percent}
                    onChange={(event) =>
                      setPlayerVolume(
                        connection.id,
                        connection.name,
                        Number(event.target.value) / 100
                      )
                    }
                    aria-label={`Volume de ${connection.name}`}
                    title={`Volume de ${connection.name}: ${percent}%`}
                    className="h-1 w-full min-w-0 cursor-pointer appearance-none rounded-full bg-emerald-200 accent-emerald-600"
                  />
                  <span
                    className={`w-7 shrink-0 text-right text-[9px] font-semibold tabular-nums ${
                      muted ? 'text-rose-500' : 'text-stone-500'
                    }`}
                  >
                    {percent}%
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
