import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { MAX_NAME_LENGTH } from '../game/world'
import { useSocketConnected } from '../hooks/useSocketConnected'
import { ensureLocalMedia } from '../media/webrtc'
import { joinRoom, SERVER_URL } from '../socket'
import { useGameStore } from '../store'
import { ChatIcon, MicIcon, UsersIcon } from './Icons'
import { Logo } from './Logo'

/**
 * ============================================================================
 *  Tela inicial / entrada na sala
 * ============================================================================
 *  O usuário digita o nome, clicamos em "Entrar":
 *   1. gravamos o nome e o status "joining" no store;
 *   2. emitimos `player:join` via Socket.io;
 *   3. o servidor responde com `init`, e o store muda para "online" —
 *      aí o App troca esta tela pelo canvas 3D.
 * ============================================================================
 */
export function JoinScreen() {
  // Recupera o nome caso o jogador volte para esta tela (ex.: timeout).
  const [name, setName] = useState(() => useGameStore.getState().selfName)
  const status = useGameStore((state) => state.status)
  const error = useGameStore((state) => state.error)
  const setSelfName = useGameStore((state) => state.setSelfName)
  const setStatus = useGameStore((state) => state.setStatus)
  const setError = useGameStore((state) => state.setError)
  const connected = useSocketConnected()

  const trimmedName = name.trim()
  const joining = status === 'joining'
  const [slowJoin, setSlowJoin] = useState(false)
  // `getUserMedia` exige contexto seguro (HTTPS ou localhost).
  const secureContext = typeof window === 'undefined' || window.isSecureContext

  // No plano free do Render o servidor hiberna e pode levar ~1 min para
  // acordar. Se o join demorar, avisamos em vez de deixar o usuário no escuro.
  useEffect(() => {
    if (!joining) {
      setSlowJoin(false)
      return
    }

    const timer = setTimeout(() => setSlowJoin(true), 6000)
    return () => clearTimeout(timer)
  }, [joining])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!trimmedName || joining) return

    setError(null)
    setSelfName(trimmedName)
    setStatus('joining')

    // Pede mic/câmera ANTES de entrar na sala. Assim as conexões WebRTC já
    // nascem com as faixas locais e o prompt de permissão aparece com contexto.
    // Se o usuário negar, o app entra mesmo assim (só com chat/avatar).
    await ensureLocalMedia()

    joinRoom(trimmedName)
  }

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden px-4 py-8">
      {/* ------------------------------------------------------------------ */}
      {/* Fundo decorativo                                                    */}
      {/* ------------------------------------------------------------------ */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/2 h-[42rem] w-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-500/10 blur-3xl" />
        <div className="absolute -left-24 top-0 h-80 w-80 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-emerald-500/10 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.16) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
            maskImage:
              'radial-gradient(ellipse at center, black 20%, transparent 72%)',
            WebkitMaskImage:
              'radial-gradient(ellipse at center, black 20%, transparent 72%)',
          }}
        />
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Card central                                                        */}
      {/* ------------------------------------------------------------------ */}
      <div className="relative z-10 w-full max-w-md animate-fade-in">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo className="h-12 w-12" />
          <h1 className="mt-4 text-3xl font-black tracking-tight">
            Echo<span className="text-cyan-400">CAV</span>
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Seu escritório virtual isométrico
          </p>
        </div>

        <form onSubmit={handleSubmit} className="glass p-6 sm:p-7">
          {!secureContext && (
            <div className="mb-4 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[10px] leading-relaxed text-amber-200">
              Este endereço não é considerado seguro pelo navegador, então
              microfone e câmera ficarão bloqueados. Use{' '}
              <span className="font-mono">localhost</span> ou sirva o app por
              HTTPS.
            </div>
          )}

          <label
            htmlFor="player-name"
            className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
          >
            Como devemos te chamar?
          </label>

          <div className="relative">
            <input
              id="player-name"
              type="text"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              value={name}
              maxLength={MAX_NAME_LENGTH}
              disabled={joining}
              onChange={(event) => {
                setName(event.target.value)
                if (error) setError(null)
              }}
              placeholder="Seu nome"
              className="w-full rounded-xl border border-white/10 bg-slate-900/80 px-4 py-3 pr-16 text-sm text-slate-100 placeholder:text-slate-600 outline-none transition focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 disabled:opacity-60"
            />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[10px] tabular-nums text-slate-500">
              {name.length}/{MAX_NAME_LENGTH}
            </span>
          </div>

          {error && (
            <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] leading-relaxed text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={!trimmedName || joining}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-violet-500 px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {joining ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-950/40 border-t-slate-950" />
                Entrando na sala...
              </>
            ) : (
              'Entrar na sala'
            )}
          </button>

          {joining && slowJoin && (
            <p className="mt-2 text-center text-[10px] leading-relaxed text-amber-300/90">
              O servidor ainda está respondendo. No plano free do Render ele pode
              levar até ~1 minuto para acordar na primeira conexão.
            </p>
          )}

          <p className="mt-2.5 text-center text-[10px] leading-relaxed text-slate-500">
            O navegador vai pedir acesso ao microfone e à câmera. Você pode
            negar e continuar usando só o chat de texto.
          </p>

          <div className="mt-4 flex items-center justify-between gap-2 text-[10px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connected ? 'bg-emerald-400' : 'animate-pulse bg-amber-400'
                }`}
              />
              {connected ? 'Servidor conectado' : 'Conectando ao servidor...'}
            </span>
            <span className="truncate font-mono text-[9px] text-slate-600">
              {SERVER_URL.replace(/^https?:\/\//, '')}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2">
            {[
              { Icon: UsersIcon, label: 'Multiplayer' },
              { Icon: MicIcon, label: 'Voz por zonas' },
              { Icon: ChatIcon, label: 'Chat' },
            ].map(({ Icon, label }) => (
              <div
                key={label}
                className="glass-soft flex flex-col items-center gap-1.5 px-2 py-3 text-center"
              >
                <Icon className="h-4 w-4 text-cyan-300" />
                <span className="text-[10px] leading-none text-slate-400">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </form>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-500">
          Dica: abra o app em duas abas (ou em outra máquina na mesma rede) para
          testar o multiplayer.
          <br />
          <span className="text-slate-600">
            WASD/setas para andar · clique no chão · arraste para girar a câmera
          </span>
        </p>
      </div>
    </div>
  )
}
