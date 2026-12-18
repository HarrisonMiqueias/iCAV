import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useSocketConnected } from '../hooks/useSocketConnected'
import { callPlayer, sendChatMessage } from '../socket'
import { useGameStore } from '../store'
import type { ChatMessage } from '../types'
import { ChatIcon, CloseIcon, SendIcon, UsersIcon, WaveIcon } from './Icons'

function formatTime(ts: number) {
  try {
    return new Date(ts).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

function SystemMessage({ message }: { message: ChatMessage }) {
  return (
    <div className="my-1 flex items-center gap-2">
      <span className="h-px flex-1 bg-stone-900/10" />
      <span className="text-center text-[9px] uppercase tracking-wider text-stone-400">
        {message.text}
      </span>
      <span className="h-px flex-1 bg-stone-900/10" />
    </div>
  )
}

function UserMessage({
  message,
  isSelf,
}: {
  message: ChatMessage
  isSelf: boolean
}) {
  const color = message.color ?? '#5b8fc9'

  return (
    <div className="animate-fade-in">
      <div className="mb-0.5 flex items-baseline gap-1.5">
        <span
          className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[8px] font-bold text-stone-900"
          style={{ backgroundColor: color }}
        >
          {message.name.charAt(0).toUpperCase()}
        </span>
        <span className="truncate text-[11px] font-semibold text-stone-800">
          {message.name}
          {isSelf && <span className="ml-1 font-normal text-stone-400">(você)</span>}
        </span>
        <span className="ml-auto shrink-0 text-[9px] tabular-nums text-stone-400">
          {formatTime(message.ts)}
        </span>
      </div>
      <p className="break-words pl-[1.375rem] text-xs leading-relaxed text-stone-700">
        {message.text}
      </p>
    </div>
  )
}

/**
 * ============================================================================
 *  Chat lateral integrado ao servidor Colyseus
 * ============================================================================
 *  - Histórico vem do store (as mensagens chegam do servidor para todos).
 *  - Enter envia; Esc fecha.
 *  - Auto-scroll para a última mensagem.
 * ============================================================================
 */
export function ChatPanel() {
  const open = useGameStore((state) => state.chatOpen)
  const messages = useGameStore((state) => state.messages)
  const selfId = useGameStore((state) => state.selfId)
  // Lista de participantes da sala inteira (não depende de proximidade/zona).
  // Usamos uma chave string para o chat não re-renderizar a cada movimento.
  const participantsKey = useGameStore((state) =>
    Object.values(state.players)
      .map((player) =>
        [player.id, player.name, player.color].join('\u0001')
      )
      .sort()
      .join('\u0002')
  )
  const participants = useMemo(() => {
    if (!participantsKey) return []
    return participantsKey.split('\u0002').map((entry) => {
      const [id, name, color] = entry.split('\u0001')
      return { id, name, color }
    })
  }, [participantsKey])
  const playerCount = participants.length
  const setChatOpen = useGameStore((state) => state.setChatOpen)
  const connected = useSocketConnected()

  const [text, setText] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Foca o campo ao abrir o painel.
  useEffect(() => {
    if (!open) return
    const timeout = window.setTimeout(() => inputRef.current?.focus(), 80)
    return () => window.clearTimeout(timeout)
  }, [open])

  // Esc fecha o chat.
  useEffect(() => {
    if (!open) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setChatOpen(false)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, setChatOpen])

  // Auto-scroll para a mensagem mais recente.
  useEffect(() => {
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [messages, open])

  if (!open) return null

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()

    const value = text.trim()
    if (!value || !connected) return

    sendChatMessage(value)
    setText('')
    inputRef.current?.focus()
  }

  return (
    <aside className="glass pointer-events-auto fixed bottom-24 right-4 top-4 z-30 flex w-[min(340px,calc(100vw-2rem))] animate-fade-in flex-col overflow-hidden">
      {/* Cabeçalho */}
      <header className="flex items-center justify-between border-b border-stone-900/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-amber-100 text-amber-700">
            <ChatIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold leading-tight text-stone-900">
              Chat da sala
            </h2>
            <p className="text-[10px] leading-tight text-stone-500">
              {playerCount} {playerCount === 1 ? 'participante' : 'participantes'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setChatOpen(false)}
          className="grid h-8 w-8 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-900/5 hover:text-stone-700"
          title="Fechar chat (Esc)"
          aria-label="Fechar chat"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </header>

      {/* Participantes: qualquer jogador da sala pode ser chamado com um aceno */}
      <section className="border-b border-stone-900/10 px-4 py-2.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-stone-400">
          <UsersIcon className="h-3 w-3" />
          Participantes
        </div>
        <ul className="max-h-28 space-y-1 overflow-y-auto pr-1">
          {participants.map((participant) => {
            const isSelf = participant.id === selfId
            return (
              <li
                key={participant.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-stone-900/[0.04] px-2 py-1"
              >
                <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-stone-800">
                  <span
                    className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[8px] font-bold text-stone-900"
                    style={{ backgroundColor: participant.color }}
                  >
                    {participant.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="truncate">{participant.name}</span>
                  {isSelf && (
                    <span className="shrink-0 text-[10px] font-normal text-stone-400">
                      (você)
                    </span>
                  )}
                </span>
                {!isSelf && (
                  <button
                    type="button"
                    onClick={() => callPlayer(participant.id)}
                    aria-label={`Acenar e chamar ${participant.name}`}
                    title={`Acenar e chamar ${participant.name} (só ele recebe o som)`}
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-sky-100 text-sky-700 transition hover:bg-sky-200"
                  >
                    <WaveIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {/* Mensagens */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-3 overflow-y-auto px-4 py-3"
      >
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-stone-900/5 text-stone-400">
              <ChatIcon className="h-5 w-5" />
            </span>
            <p className="text-xs text-stone-500">
              Nenhuma mensagem ainda.
              <br />
              Diga oi para a equipe!
            </p>
          </div>
        )}

        {messages.map((message) =>
          message.system ? (
            <SystemMessage key={message.id} message={message} />
          ) : (
            <UserMessage
              key={message.id}
              message={message}
              isSelf={message.playerId === selfId}
            />
          )
        )}
      </div>

      {/* Campo de envio */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-stone-900/10 p-3"
      >
        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={300}
          placeholder={connected ? 'Escreva uma mensagem...' : 'Reconectando...'}
          disabled={!connected}
          className="h-10 min-w-0 flex-1 rounded-xl border border-stone-300/70 bg-white/80 px-3 text-xs text-stone-800 placeholder:text-stone-400 outline-none transition focus:border-amber-400/60 focus:ring-2 focus:ring-amber-300/30 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!text.trim() || !connected}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500 text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
          title="Enviar mensagem"
          aria-label="Enviar mensagem"
        >
          <SendIcon className="h-4 w-4" />
        </button>
      </form>

      {!connected && (
        <div className="bg-amber-50 px-4 py-1.5 text-center text-[10px] text-amber-700">
          Reconectando ao servidor...
        </div>
      )}
    </aside>
  )
}
