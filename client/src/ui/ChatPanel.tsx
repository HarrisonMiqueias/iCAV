import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useSocketConnected } from '../hooks/useSocketConnected'
import { sendChatMessage } from '../socket'
import { useGameStore } from '../store'
import type { ChatMessage } from '../types'
import { ChatIcon, CloseIcon, SendIcon } from './Icons'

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
      <span className="h-px flex-1 bg-white/5" />
      <span className="text-center text-[9px] uppercase tracking-wider text-slate-500">
        {message.text}
      </span>
      <span className="h-px flex-1 bg-white/5" />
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
  const color = message.color ?? '#38bdf8'

  return (
    <div className="animate-fade-in">
      <div className="mb-0.5 flex items-baseline gap-1.5">
        <span
          className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[8px] font-bold text-slate-950"
          style={{ backgroundColor: color }}
        >
          {message.name.charAt(0).toUpperCase()}
        </span>
        <span
          className="truncate text-[11px] font-semibold"
          style={{ color }}
        >
          {message.name}
          {isSelf && <span className="ml-1 font-normal text-slate-500">(você)</span>}
        </span>
        <span className="ml-auto shrink-0 text-[9px] tabular-nums text-slate-600">
          {formatTime(message.ts)}
        </span>
      </div>
      <p className="break-words pl-[1.375rem] text-xs leading-relaxed text-slate-200">
        {message.text}
      </p>
    </div>
  )
}

/**
 * ============================================================================
 *  Chat lateral integrado ao Socket.io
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
  const playerCount = useGameStore(
    (state) => Object.keys(state.players).length
  )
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
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-cyan-400/15 text-cyan-300">
            <ChatIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold leading-tight text-slate-100">
              Chat da sala
            </h2>
            <p className="text-[10px] leading-tight text-slate-500">
              {playerCount} {playerCount === 1 ? 'participante' : 'participantes'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setChatOpen(false)}
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-slate-100"
          title="Fechar chat (Esc)"
          aria-label="Fechar chat"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </header>

      {/* Mensagens */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-3 overflow-y-auto px-4 py-3"
      >
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-white/5 text-slate-500">
              <ChatIcon className="h-5 w-5" />
            </span>
            <p className="text-xs text-slate-500">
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
        className="flex items-center gap-2 border-t border-white/10 p-3"
      >
        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={300}
          placeholder={connected ? 'Escreva uma mensagem...' : 'Reconectando...'}
          disabled={!connected}
          className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/70 px-3 text-xs text-slate-100 placeholder:text-slate-600 outline-none transition focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/25 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!text.trim() || !connected}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-cyan-400 text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          title="Enviar mensagem"
          aria-label="Enviar mensagem"
        >
          <SendIcon className="h-4 w-4" />
        </button>
      </form>

      {!connected && (
        <div className="bg-amber-500/15 px-4 py-1.5 text-center text-[10px] text-amber-300">
          Reconectando ao servidor...
        </div>
      )}
    </aside>
  )
}
