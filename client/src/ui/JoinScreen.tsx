import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { MAX_NAME_LENGTH } from '../game/world'
import { useSocketConnected } from '../hooks/useSocketConnected'
import { ensureLocalMedia } from '../media/webrtc'
import { joinRoom, SERVER_URL } from '../socket'
import {
  ROOMS,
  roomRequiresPassword,
  useGameStore,
  type RoomId,
} from '../store'
import type { Gender } from '../types'
import { ChatIcon, FemaleIcon, MaleIcon, MicIcon, UsersIcon } from './Icons'
import { Logo } from './Logo'

const GENDER_OPTIONS: { value: Gender; label: string; Icon: typeof MaleIcon }[] = [
  { value: 'male', label: 'Masculino', Icon: MaleIcon },
  { value: 'female', label: 'Feminino', Icon: FemaleIcon },
]

/**
 * ============================================================================
 *  Tela inicial / entrada na sala
 * ============================================================================
 *  O usuário digita o nome, clicamos em "Entrar":
 *   1. gravamos o nome e o status "joining" no store;
 *   2. entramos na sala Colyseus (`itarget`/`convidados`);
 *   3. o servidor responde com `init`, e o store muda para "online" —
 *      aí o App troca esta tela pelo canvas 3D.
 * ============================================================================
 */
export function JoinScreen() {
  // Recupera o nome caso o jogador volte para esta tela (ex.: timeout).
  const [name, setName] = useState(() => useGameStore.getState().selfName)
  const [room, setRoom] = useState<RoomId>(
    () => useGameStore.getState().selfRoom
  )
  const [password, setPassword] = useState('')
  const status = useGameStore((state) => state.status)
  const error = useGameStore((state) => state.error)
  const setSelfName = useGameStore((state) => state.setSelfName)
  const setSelfRoom = useGameStore((state) => state.setSelfRoom)
  const setSelfRoomPassword = useGameStore(
    (state) => state.setSelfRoomPassword
  )
  const selfGender = useGameStore((state) => state.selfGender)
  const setSelfGender = useGameStore((state) => state.setSelfGender)
  const setStatus = useGameStore((state) => state.setStatus)
  const setError = useGameStore((state) => state.setError)
  const connected = useSocketConnected()

  const trimmedName = name.trim()
  const needsPassword = roomRequiresPassword(room)
  const passwordOk = !needsPassword || password.length > 0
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
    if (!trimmedName || !passwordOk || joining) return

    const roomPassword = needsPassword ? password : ''

    setError(null)
    setSelfName(trimmedName)
    setSelfRoom(room)
    setSelfRoomPassword(roomPassword)
    setStatus('joining')

    // Pede mic/câmera ANTES de entrar na sala. Assim as conexões WebRTC já
    // nascem com as faixas locais e o prompt de permissão aparece com contexto.
    // Se o usuário negar, o app entra mesmo assim (só com chat/avatar).
    await ensureLocalMedia()

    joinRoom(trimmedName, room, roomPassword)
  }

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden px-4 py-8">
      {/* ------------------------------------------------------------------ */}
      {/* Fundo decorativo                                                    */}
      {/* ------------------------------------------------------------------ */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/2 h-[42rem] w-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-200/35 blur-3xl" />
        <div className="absolute -left-24 top-0 h-80 w-80 rounded-full bg-rose-300/25 blur-3xl" />
        <div className="absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-emerald-300/25 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(120,100,80,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(120,100,80,0.12) 1px, transparent 1px)',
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
          <h1 className="mt-4 text-3xl font-black tracking-tight text-stone-900">
            i<span className="text-amber-600">CAV</span>
          </h1>
          <p className="mt-1.5 text-sm text-stone-500">
            Seu escritório virtual isométrico
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          autoComplete="on"
          className="glass p-6 sm:p-7"
        >
          {!secureContext && (
            <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[10px] leading-relaxed text-amber-800">
              Este endereço não é considerado seguro pelo navegador, então
              microfone e câmera ficarão bloqueados. Use{' '}
              <span className="font-mono">localhost</span> ou sirva o app por
              HTTPS.
            </div>
          )}

          <label
            htmlFor="player-name"
            className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-stone-500"
          >
            Como devemos te chamar?
          </label>

          <div className="relative">
            <input
              id="player-name"
              type="text"
              autoFocus
              autoComplete="username"
              spellCheck={false}
              value={name}
              maxLength={MAX_NAME_LENGTH}
              disabled={joining}
              onChange={(event) => {
                setName(event.target.value)
                if (error) setError(null)
              }}
              placeholder="Seu nome"
              className="w-full rounded-xl border border-stone-300/70 bg-white/85 px-4 py-3 pr-16 text-sm text-stone-800 placeholder:text-stone-400 outline-none transition focus:border-amber-400/70 focus:ring-2 focus:ring-amber-300/40 disabled:opacity-60"
            />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[10px] tabular-nums text-stone-400">
              {name.length}/{MAX_NAME_LENGTH}
            </span>
          </div>

          <label
            htmlFor="room-name"
            className="mb-2 mt-4 block text-[11px] font-semibold uppercase tracking-wider text-stone-500"
          >
            Sala
          </label>

          <select
            id="room-name"
            value={room}
            disabled={joining}
            onChange={(event) => {
              setRoom(event.target.value as RoomId)
              setPassword('')
              if (error) setError(null)
            }}
            className="w-full rounded-xl border border-stone-300/70 bg-white/85 px-4 py-3 text-sm text-stone-800 outline-none transition focus:border-amber-400/70 focus:ring-2 focus:ring-amber-300/40 disabled:opacity-60"
          >
            {ROOMS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
                {option.requiresPassword ? ' 🔒' : ''}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-[10px] leading-relaxed text-stone-500">
            Quem escolher a mesma sala aparece junto com você.
          </p>

          {needsPassword && (
            <>
              <label
                htmlFor="room-password"
                className="mb-2 mt-4 block text-[11px] font-semibold uppercase tracking-wider text-stone-500"
              >
                Senha da sala
              </label>
              <input
                id="room-password"
                type="password"
                autoComplete="current-password"
                value={password}
                maxLength={64}
                disabled={joining}
                onChange={(event) => {
                  setPassword(event.target.value)
                  if (error) setError(null)
                }}
                placeholder="Digite a senha da sala Itarget"
                className="w-full rounded-xl border border-stone-300/70 bg-white/85 px-4 py-3 text-sm text-stone-800 placeholder:text-stone-400 outline-none transition focus:border-amber-400/70 focus:ring-2 focus:ring-amber-300/40 disabled:opacity-60"
              />
            </>
          )}

          <fieldset className="mt-4" disabled={joining}>
            <legend className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Personagem
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {GENDER_OPTIONS.map(({ value, label, Icon }) => {
                const selected = selfGender === value
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelfGender(value)}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                      selected
                        ? 'border-amber-400 bg-amber-50 text-amber-900 ring-2 ring-amber-300/50'
                        : 'border-stone-300/70 bg-white/70 text-stone-600 hover:border-amber-300/70 hover:bg-amber-50/60'
                    }`}
                  >
                    <Icon
                      className={`h-5 w-5 ${
                        selected ? 'text-amber-600' : 'text-stone-400'
                      }`}
                    />
                    {label}
                  </button>
                )
              })}
            </div>
          </fieldset>

          {error && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] leading-relaxed text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={!trimmedName || !passwordOk || joining}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-amber-600/30 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {joining ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                Entrando na sala...
              </>
            ) : (
              'Entrar na sala'
            )}
          </button>

          {joining && slowJoin && (
            <p className="mt-2 text-center text-[10px] leading-relaxed text-amber-700">
              O servidor ainda está respondendo. No plano free do Render ele pode
              levar até ~1 minuto para acordar na primeira conexão.
            </p>
          )}

          <p className="mt-2.5 text-center text-[10px] leading-relaxed text-stone-500">
            O navegador vai pedir acesso ao microfone e à câmera. Você pode
            negar e continuar usando só o chat de texto.
          </p>

          <div className="mt-4 flex items-center justify-between gap-2 text-[10px] text-stone-500">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connected ? 'bg-emerald-500' : 'animate-pulse bg-amber-500'
                }`}
              />
              {connected ? 'Servidor conectado' : 'Conectando ao servidor...'}
            </span>
            <span className="truncate font-mono text-[9px] text-stone-400">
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
                <Icon className="h-4 w-4 text-amber-600" />
                <span className="text-[10px] leading-none text-stone-500">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </form>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-stone-500">
          Dica: abra o app em duas abas (ou em outra máquina na mesma rede) para
          testar o multiplayer.
          <br />
          <span className="text-stone-400">
            WASD/setas para andar · duplo clique no chão · F senta · role para dar zoom
          </span>
        </p>
      </div>
    </div>
  )
}
