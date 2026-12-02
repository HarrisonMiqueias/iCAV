import type { ReactNode } from 'react'
import { setCamEnabled, setMicEnabled, setScreenEnabled } from '../media/webrtc'
import { useGameStore } from '../store'
import {
  CamIcon,
  CamOffIcon,
  ChatIcon,
  MicIcon,
  MicOffIcon,
  ScreenIcon,
  ScreenOffIcon,
} from './Icons'

interface ControlButtonProps {
  onClick: () => void
  label: string
  title: string
  active?: boolean
  danger?: boolean
  badge?: number
  children: ReactNode
}

/** Botão circular de controle com rótulo e estado colorido. */
function ControlButton({
  onClick,
  label,
  title,
  active = false,
  danger = false,
  badge,
  children,
}: ControlButtonProps) {
  const tone = active
    ? 'border-emerald-300 bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
    : danger
      ? 'border-rose-200 bg-rose-100 text-rose-600 hover:bg-rose-200'
      : 'border-stone-200 bg-white/70 text-stone-600 hover:bg-white'

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`relative flex h-14 w-14 flex-col items-center justify-center gap-1 rounded-xl border transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 ${tone}`}
    >
      {children}
      <span className="text-[9px] font-semibold leading-none tracking-wide">
        {label}
      </span>

      {badge ? (
        <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-amber-400 px-1 text-[9px] font-bold leading-none text-stone-900">
          {badge > 9 ? '9+' : badge}
        </span>
      ) : null}
    </button>
  )
}

/**
 * ============================================================================
 *  Barra inferior estilo Gather
 * ============================================================================
 *  - Avatar + nome do jogador local.
 *  - Mutar/desmutar microfone (faixa real do WebRTC + estado na sala).
 *  - Ligar/desligar câmera (faixa real do WebRTC).
 *  - Abrir/fechar o chat lateral, com badge de mensagens não lidas.
 * ============================================================================
 */
export function BottomBar() {
  const self = useGameStore((state) =>
    state.selfId ? state.players[state.selfId] : undefined
  )
  const selfName = useGameStore((state) => state.selfName)
  const micOn = useGameStore((state) => state.micOn)
  const camOn = useGameStore((state) => state.camOn)
  const screenOn = useGameStore((state) => state.screenOn)
  const chatOpen = useGameStore((state) => state.chatOpen)
  const unread = useGameStore((state) => state.unread)
  const toggleChat = useGameStore((state) => state.toggleChat)

  const color = self?.color ?? '#5b8fc9'
  const displayName = self?.name || selfName || 'Você'

  const handleToggleMic = () => {
    // Liga/desliga a faixa real do microfone e sincroniza o estado na sala.
    void setMicEnabled(!micOn)
  }

  const handleToggleCam = () => {
    // Liga/desliga a faixa real da câmera e sincroniza o estado na sala.
    void setCamEnabled(!camOn)
  }

  const handleToggleScreen = () => {
    // A tela só é enviada para quem está no raio de proximidade/zona.
    void setScreenEnabled(!screenOn)
  }

  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-30 -translate-x-1/2 px-3">
      <div className="pointer-events-auto glass flex items-center gap-2 p-2">
        {/* Avatar + nome */}
        <div className="flex items-center gap-2 pl-2 pr-1">
          <span
            className="grid h-9 w-9 place-items-center rounded-full text-sm font-bold text-stone-900 ring-2 ring-white/70"
            style={{ backgroundColor: color }}
          >
            {displayName.charAt(0).toUpperCase()}
          </span>
          <div className="hidden max-w-[7rem] sm:block">
            <p className="truncate text-xs font-semibold text-stone-900">
              {displayName}
            </p>
            <p className="flex items-center gap-1 text-[9px] text-emerald-600">
              <span className="h-1 w-1 rounded-full bg-emerald-500" />
              online
            </p>
          </div>
        </div>

        <div className="mx-1 h-9 w-px bg-stone-900/10" />

        {/* Controles */}
        <div className="flex items-center gap-1.5">
          <ControlButton
            onClick={handleToggleMic}
            label={micOn ? 'Mic' : 'Mudo'}
            title={micOn ? 'Mutar microfone' : 'Ativar microfone'}
            active={micOn}
            danger={!micOn}
          >
            {micOn ? (
              <MicIcon className="h-4 w-4" />
            ) : (
              <MicOffIcon className="h-4 w-4" />
            )}
          </ControlButton>

          <ControlButton
            onClick={handleToggleCam}
            label="Câmera"
            title={camOn ? 'Desligar câmera' : 'Ligar câmera'}
            active={camOn}
            danger={!camOn}
          >
            {camOn ? (
              <CamIcon className="h-4 w-4" />
            ) : (
              <CamOffIcon className="h-4 w-4" />
            )}
          </ControlButton>

          <ControlButton
            onClick={handleToggleScreen}
            label="Tela"
            title={
              screenOn
                ? 'Parar compartilhamento de tela'
                : 'Compartilhar tela (só quem está por perto vê)'
            }
            active={screenOn}
          >
            {screenOn ? (
              <ScreenIcon className="h-4 w-4" />
            ) : (
              <ScreenOffIcon className="h-4 w-4" />
            )}
          </ControlButton>

          <ControlButton
            onClick={toggleChat}
            label="Chat"
            title={chatOpen ? 'Fechar chat' : 'Abrir chat'}
            active={chatOpen}
            badge={unread}
          >
            <ChatIcon className="h-4 w-4" />
          </ControlButton>
        </div>
      </div>
    </div>
  )
}
