import { useGameStore } from '../store'
import { SignalIcon } from './Icons'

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
 * ============================================================================
 */
export function ConnectionsPanel() {
  const connections = useGameStore((state) => state.connections)

  if (connections.length === 0) return null

  return (
    <div className="pointer-events-none fixed left-1/2 top-4 z-20 w-[min(300px,calc(100vw-8rem))] -translate-x-1/2 animate-fade-in">
      <div className="glass px-3 py-2.5">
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

        <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
          {connections.map((connection) => (
            <li
              key={connection.id}
              className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50/80 px-2 py-1.5"
            >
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
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
