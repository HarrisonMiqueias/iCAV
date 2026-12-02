import { useSocketBridge } from './hooks/useSocketBridge'
import { useGameStore } from './store'
import { GameView } from './ui/GameView'
import { JoinScreen } from './ui/JoinScreen'

/**
 * Raiz do app.
 *
 * - `useSocketBridge` registra os listeners do Socket.io uma única vez.
 * - Enquanto o jogador não entrou na sala, mostramos a tela inicial.
 * - Após o `init` do servidor, o store muda para "online" e o canvas monta.
 */
export default function App() {
  useSocketBridge()
  const status = useGameStore((state) => state.status)

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#050a14] text-slate-100">
      {status === 'online' ? <GameView /> : <JoinScreen />}
    </main>
  )
}
