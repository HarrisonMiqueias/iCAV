import { useEffect, useState, type ReactNode } from 'react'
import { useMediaStore } from '../media/mediaStore'
import {
  setCamEnabled,
  setMicEnabled,
  setNoiseSuppressionEnabled,
  setScreenEnabled,
} from '../media/webrtc'
import { leaveRoom } from '../socket'
import { useGameStore } from '../store'
import {
  CamIcon,
  CamOffIcon,
  ChatIcon,
  CloseIcon,
  LogoutIcon,
  MicIcon,
  MicOffIcon,
  ScreenIcon,
  ScreenOffIcon,
  VolumeIcon,
  VolumeOffIcon,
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
      className={`relative flex h-11 w-11 flex-col items-center justify-center gap-1 rounded-xl border transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 sm:h-14 sm:w-14 ${tone}`}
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
 * Painel de áudio: volume dos outros jogadores e redução de ruído do mic.
 *
 * O volume vale para todos os áudios remotos (`<audio>` no mixer) e a
 * redução de ruído reconfigura a faixa do microfone em tempo real.
 */
function AudioSettingsPanel({ onClose }: { onClose: () => void }) {
  const remoteVolume = useMediaStore((state) => state.remoteVolume)
  const noiseSuppression = useMediaStore((state) => state.noiseSuppression)
  const setRemoteVolume = useMediaStore((state) => state.setRemoteVolume)

  const percent = Math.round(remoteVolume * 100)

  return (
    <div className="absolute bottom-full left-1/2 z-40 mb-3 w-72 -translate-x-1/2 animate-fade-in rounded-2xl border border-white/70 bg-white/95 p-3 text-stone-700 shadow-2xl shadow-stone-900/20 backdrop-blur-xl">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500">
          Áudio
        </span>
        <button
          type="button"
          onClick={onClose}
          title="Fechar"
          aria-label="Fechar painel de áudio"
          className="grid h-6 w-6 place-items-center rounded-md text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-600"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2">
        <div className="flex items-center justify-between">
          <label htmlFor="remote-volume" className="text-xs font-medium">
            Volume geral
          </label>
          <span className="text-[10px] font-semibold tabular-nums text-stone-500">
            {percent}%
          </span>
        </div>
        <input
          id="remote-volume"
          type="range"
          min={0}
          max={100}
          step={5}
          value={percent}
          onChange={(event) =>
            setRemoteVolume(Number(event.target.value) / 100)
          }
          className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-stone-200 accent-emerald-500"
        />
        <div className="mt-1 flex justify-between text-[9px] text-stone-400">
          <span>{percent === 0 ? 'Mudo' : 'Baixo'}</span>
          <span>Máximo</span>
        </div>
        <p className="mt-1.5 text-[9px] leading-snug text-stone-400">
          Vale para todos. O volume individual de cada jogador fica no painel
          “Conectado com”.
        </p>
      </div>

      <div className="my-3 h-px bg-stone-900/10" />

      <button
        type="button"
        role="switch"
        aria-checked={noiseSuppression}
        onClick={() => void setNoiseSuppressionEnabled(!noiseSuppression)}
        className="flex w-full items-center justify-between gap-3 rounded-lg text-left"
      >
        <span className="min-w-0">
          <span className="block text-xs font-medium">
            Remover ruído
            <span
              className={`ml-1.5 text-[9px] font-semibold uppercase tracking-wide ${
                noiseSuppression ? 'text-emerald-600' : 'text-stone-400'
              }`}
            >
              {noiseSuppression ? 'ativo' : 'inativo'}
            </span>
          </span>
          <span className="block text-[10px] leading-snug text-stone-500">
            Corta ruído de fundo do seu microfone antes de enviar
          </span>
        </span>
        <span
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
            noiseSuppression ? 'bg-emerald-500' : 'bg-stone-300'
          }`}
        >
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
              noiseSuppression ? 'translate-x-[18px]' : 'translate-x-0.5'
            }`}
          />
        </span>
      </button>
    </div>
  )
}

/**
 * ============================================================================
 *  Barra inferior estilo Gather
 * ============================================================================
 *  - Avatar + nome do jogador local.
 *  - Mutar/desmutar microfone (faixa real do WebRTC + estado na sala).
 *  - Ligar/desligar câmera (faixa real do WebRTC).
 *  - Volume dos outros jogadores e redução de ruído do microfone.
 *  - Abrir/fechar o chat lateral, com badge de mensagens não lidas.
 * ============================================================================
 */
export function BottomBar() {
  const self = useGameStore((state) =>
    state.selfId ? state.players[state.selfId] : undefined
  )
  const selfName = useGameStore((state) => state.selfName)
  const selfRoom = useGameStore((state) => state.selfRoom)
  const micOn = useGameStore((state) => state.micOn)
  const camOn = useGameStore((state) => state.camOn)
  const screenOn = useGameStore((state) => state.screenOn)
  const chatOpen = useGameStore((state) => state.chatOpen)
  const unread = useGameStore((state) => state.unread)
  const toggleChat = useGameStore((state) => state.toggleChat)
  const remoteVolume = useMediaStore((state) => state.remoteVolume)
  const [audioOpen, setAudioOpen] = useState(false)

  // Fecha o painel de áudio com Esc.
  useEffect(() => {
    if (!audioOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAudioOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [audioOpen])

  const color = self?.color ?? '#5b8fc9'
  const displayName = self?.name || selfName || 'Você'
  const roomName = self?.room || selfRoom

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

  const handleLeave = () => {
    // Reseta o estado local (o GameView desmonta e o WebRTC é encerrado no
    // cleanup) e avisa o servidor para os outros verem a saída na hora.
    setAudioOpen(false)
    leaveRoom()
  }

  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-30 -translate-x-1/2 px-3">
      <div className="pointer-events-auto glass relative flex items-center gap-2 p-2">
        {audioOpen ? (
          <AudioSettingsPanel onClose={() => setAudioOpen(false)} />
        ) : null}

        {/* Avatar + nome (escondido em telas muito estreitas para caber os controles) */}
        <div className="hidden items-center gap-2 pl-2 pr-1 sm:flex">
          <span
            className="grid h-9 w-9 place-items-center rounded-full text-sm font-bold text-stone-900 ring-2 ring-white/70"
            style={{ backgroundColor: color }}
          >
            {displayName.charAt(0).toUpperCase()}
          </span>
          <div className="hidden min-w-0 max-w-[9rem] sm:block">
            <p className="truncate text-xs font-semibold text-stone-900">
              {displayName}
            </p>
            <p className="flex min-w-0 items-center gap-1 text-[9px] text-emerald-600">
              <span className="h-1 w-1 shrink-0 rounded-full bg-emerald-500" />
              <span className="shrink-0">online</span>
              <span
                className="truncate text-stone-500"
                title={`Sala: ${roomName}`}
              >
                · {roomName}
              </span>
            </p>
          </div>
        </div>

        <div className="mx-1 hidden h-9 w-px bg-stone-900/10 sm:block" />

        {/* Controles */}
        <div className="flex items-center gap-0.5 sm:gap-1.5">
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
            onClick={() => setAudioOpen((open) => !open)}
            label="Áudio"
            title="Volume dos outros e redução de ruído"
            active={audioOpen}
          >
            {remoteVolume === 0 ? (
              <VolumeOffIcon className="h-4 w-4" />
            ) : (
              <VolumeIcon className="h-4 w-4" />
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

          <div className="mx-1 hidden h-9 w-px bg-stone-900/10 sm:block" />

          <ControlButton
            onClick={handleLeave}
            label="Sair"
            title="Sair da sala e voltar à tela de login"
            danger
          >
            <LogoutIcon className="h-4 w-4" />
          </ControlButton>
        </div>
      </div>
    </div>
  )
}
