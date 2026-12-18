import { useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useBattleshipStore } from '../battleshipStore'
import {
  resolvePlayerVolume,
  useMediaStore,
} from '../media/mediaStore'
import { forceMutePlayer, inviteBattleship } from '../socket'
import { useGameStore } from '../store'
import {
  BattleshipIcon,
  MicIcon,
  MicOffIcon,
  SignalIcon,
  VolumeIcon,
  VolumeOffIcon,
} from './Icons'

/**
 * ============================================================================
 *  Painel "Conectado com"
 * ============================================================================
 *  Flutua no canto superior direito sempre que o jogador local está:
 *   - dentro do raio de proximidade de alguém; ou
 *   - na mesma zona privada de alguém (mesmo que longe).
 *
 *  É o feedback visual principal da regra "voz por zonas": o áudio remoto
 *  só é liberado para quem aparece nesta lista.
 *
 *  Cada linha também tem:
 *   - um slider de volume individual e um botão de alto-falante que muta o
 *     jogador **só para você** (volume local, restaura ao desmutar);
 *   - um botão de microfone que desliga o mic dele **para todos** (o servidor
 *     avisa o cliente do jogador, que para de transmitir; ele pode religar
 *     depois pelo próprio botão).
 *
 *  O volume efetivo é o volume geral (painel "Áudio") multiplicado pelo
 *  individual. O ajuste é salvo pelo nome, então continua valendo nas
 *  próximas sessões.
 * ============================================================================
 */
export function ConnectionsPanel() {
  const connections = useGameStore((state) => state.connections)
  const chatOpen = useGameStore((state) => state.chatOpen)
  const playerVolumes = useMediaStore((state) => state.playerVolumes)
  const playerVolumesByName = useMediaStore(
    (state) => state.playerVolumesByName
  )
  const setPlayerVolume = useMediaStore((state) => state.setPlayerVolume)

  // Estado real do microfone de cada jogador (vem do servidor). `useShallow`
  // evita re-render a cada tick de posição.
  const playerMicStates = useGameStore(
    useShallow((state) =>
      Object.fromEntries(
        Object.values(state.players).map((player) => [player.id, player.micOn])
      )
    )
  )
  const inMatch = useBattleshipStore((state) => Boolean(state.match))
  const busyInviting = useBattleshipStore((state) =>
    Boolean(state.inviteSentTo)
  )

  // Último volume > 0 de cada jogador: permite desmutar voltando ao valor
  // anterior em vez de sempre saltar para 100%.
  const lastVolumeRef = useRef<Record<string, number>>({})

  if (connections.length === 0) return null

  /** Muta (volume 0) ou restaura o volume anterior daquele jogador. */
  const toggleMute = (id: string, name: string, percent: number) => {
    if (percent > 0) {
      lastVolumeRef.current[id] = percent / 100
      setPlayerVolume(id, name, 0)
      return
    }

    setPlayerVolume(id, name, lastVolumeRef.current[id] ?? 1)
  }

  return (
    <div
      className={`pointer-events-none fixed top-4 z-20 w-[min(300px,calc(100vw-8rem))] animate-fade-in ${
        // Com o chat aberto, sai da frente dele em telas largas.
        chatOpen ? 'right-4 lg:right-[calc(340px+2rem)]' : 'right-4'
      }`}
    >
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
            const micOn = playerMicStates[connection.id] ?? false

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

                <div className="mt-1 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      toggleMute(connection.id, connection.name, percent)
                    }
                    aria-label={
                      muted
                        ? `Ativar som de ${connection.name}`
                        : `Silenciar ${connection.name} para você`
                    }
                    aria-pressed={muted}
                    title={
                      muted
                        ? `Ativar som de ${connection.name}`
                        : `Silenciar ${connection.name} só para você`
                    }
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-md transition ${
                      muted
                        ? 'bg-rose-100 text-rose-600 hover:bg-rose-200'
                        : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                    }`}
                  >
                    {muted ? (
                      <VolumeOffIcon className="h-3.5 w-3.5" />
                    ) : (
                      <VolumeIcon className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => forceMutePlayer(connection.id)}
                    disabled={!micOn}
                    aria-label={
                      micOn
                        ? `Desligar o microfone de ${connection.name} para todos`
                        : `Microfone de ${connection.name} já está desligado`
                    }
                    title={
                      micOn
                        ? `Desligar o microfone de ${connection.name} para todos`
                        : `Microfone de ${connection.name} já está desligado`
                    }
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-md transition ${
                      micOn
                        ? 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                        : 'cursor-default bg-stone-100 text-stone-400'
                    }`}
                  >
                    {micOn ? (
                      <MicIcon className="h-3.5 w-3.5" />
                    ) : (
                      <MicOffIcon className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => inviteBattleship(connection.id)}
                    disabled={inMatch || busyInviting}
                    aria-label={`Desafiar ${connection.name} para Batalha Naval`}
                    title={
                      inMatch
                        ? 'Você já está em uma partida'
                        : busyInviting
                          ? 'Aguarde a resposta do convite enviado'
                          : `Desafiar ${connection.name} para Batalha Naval`
                    }
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-md transition ${
                      inMatch || busyInviting
                        ? 'cursor-default bg-stone-100 text-stone-400'
                        : 'bg-sky-100 text-sky-700 hover:bg-sky-200'
                    }`}
                  >
                    <BattleshipIcon className="h-3.5 w-3.5" />
                  </button>

                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={percent}
                    onChange={(event) => {
                      const volume = Number(event.target.value) / 100
                      if (volume > 0) {
                        lastVolumeRef.current[connection.id] = volume
                      }
                      setPlayerVolume(
                        connection.id,
                        connection.name,
                        volume
                      )
                    }}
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
