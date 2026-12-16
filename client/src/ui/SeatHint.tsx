import { findSeat } from '../game/seating'
import { useGameStore } from '../store'

/**
 * Aviso flutuante da tecla F: aparece quando o jogador local está perto de
 * um assento livre ("F para sentar") ou quando já está sentado ("F para
 * levantar").
 */
export function SeatHint() {
  const selfSeatId = useGameStore((state) =>
    state.selfId ? state.players[state.selfId]?.seatId ?? null : null
  )
  const nearSeatId = useGameStore((state) => state.nearSeatId)

  const seated = Boolean(findSeat(selfSeatId))
  if (!seated && !nearSeatId) return null

  return (
    <div className="pointer-events-none fixed bottom-28 left-1/2 z-20 -translate-x-1/2">
      <div className="glass-soft flex items-center gap-2 px-3 py-1.5 text-[11px] font-medium text-stone-600 shadow-sm">
        <kbd className="rounded bg-stone-900/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-stone-700">
          F
        </kbd>
        {seated ? 'para levantar' : 'para sentar'}
      </div>
    </div>
  )
}
