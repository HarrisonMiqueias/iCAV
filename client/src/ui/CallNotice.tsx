import { useEffect } from 'react'
import { useGameStore } from '../store'
import { CloseIcon, WaveIcon } from './Icons'

/**
 * Aviso exibido apenas para o jogador chamado: mostra quem está acenando
 * e some sozinho depois de alguns segundos.
 */
export function CallNotice() {
  const notice = useGameStore((state) => state.callNotice)
  const setCallNotice = useGameStore((state) => state.setCallNotice)

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => {
      if (useGameStore.getState().callNotice?.id === notice.id) {
        setCallNotice(null)
      }
    }, 4500)
    return () => window.clearTimeout(timer)
  }, [notice, setCallNotice])

  if (!notice) return null

  return (
    <div className="pointer-events-auto fixed left-1/2 top-20 z-30 -translate-x-1/2 animate-fade-in">
      <div className="glass flex items-center gap-2.5 px-3.5 py-2.5 shadow-lg shadow-stone-900/10">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700">
          <WaveIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: notice.color ?? '#f59e0b' }}
            />
            <span className="truncate">{notice.name}</span>
            está te chamando
          </p>
          <p className="text-[10px] text-stone-500">Acenou para você 👋</p>
        </div>
        <button
          type="button"
          onClick={() => setCallNotice(null)}
          aria-label="Fechar aviso de chamada"
          className="ml-1 grid h-6 w-6 shrink-0 place-items-center rounded-md text-stone-400 transition hover:bg-stone-900/10 hover:text-stone-700"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
