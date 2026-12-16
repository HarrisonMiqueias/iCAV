import { useSocketConnected } from '../hooks/useSocketConnected'
import { useGameStore } from '../store'
import { PinIcon, UsersIcon } from './Icons'
import { Logo } from './Logo'

/**
 * HUD do canto superior esquerdo: identidade da sala, contagem de online,
 * zona atual do jogador e dicas de controle.
 */
export function RoomHud() {
  const playerCount = useGameStore(
    (state) => Object.keys(state.players).length
  )
  const zone = useGameStore((state) => state.selfZone)
  const connected = useSocketConnected()

  return (
    <div className="pointer-events-none fixed left-4 top-4 z-20 hidden w-64 flex-col gap-2 lg:flex">
      <div className="glass px-3.5 py-3">
        <div className="flex items-center gap-2.5">
          <Logo className="h-8 w-8" />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold leading-tight text-stone-900">
              EchoCAV
            </h1>
            <p className="text-[10px] leading-tight text-stone-500">
              Escritório virtual · MVP
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-stone-900/[0.06] px-2 py-1 text-[10px] text-stone-600">
            <UsersIcon className="h-3 w-3 text-amber-600" />
            {playerCount} online
          </span>

          {zone ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-medium"
              style={{
                borderColor: `${zone.accent}55`,
                backgroundColor: `${zone.color}55`,
                color: zone.accent,
              }}
            >
              <PinIcon className="h-3 w-3" />
              {zone.name}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-stone-900/[0.06] px-2 py-1 text-[10px] text-stone-500">
              <PinIcon className="h-3 w-3" />
              Área aberta
            </span>
          )}
        </div>
      </div>

      <div className="glass-soft px-3 py-2 text-[10px] leading-relaxed text-stone-500">
        <kbd className="rounded bg-stone-900/10 px-1 py-0.5 font-mono text-[9px] text-stone-700">
          WASD
        </kbd>{' '}
        ou{' '}
        <kbd className="rounded bg-stone-900/10 px-1 py-0.5 font-mono text-[9px] text-stone-700">
          setas
        </kbd>{' '}
        para andar · duplo clique no chão ·{' '}
        <kbd className="rounded bg-stone-900/10 px-1 py-0.5 font-mono text-[9px] text-stone-700">
          F
        </kbd>{' '}
        senta ·{' '}
        <kbd className="rounded bg-stone-900/10 px-1 py-0.5 font-mono text-[9px] text-stone-700">
          G
        </kbd>{' '}
        bate no jogador perto ·{' '}
        <kbd className="rounded bg-stone-900/10 px-1 py-0.5 font-mono text-[9px] text-stone-700">
          Y
        </kbd>{' '}
        agacha e deixa um bolo · role para dar zoom
      </div>

      {!connected && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[10px] font-medium text-amber-700">
          Reconectando ao servidor...
        </div>
      )}
    </div>
  )
}
