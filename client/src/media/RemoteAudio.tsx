import { useEffect, useRef } from 'react'
import { useGameStore } from '../store'
import {
  registerRemoteAudio,
  reportAudioBlocked,
  unregisterRemoteAudio,
} from './audioUnlock'
import { useMediaStore } from './mediaStore'

interface RemoteAudioStreamProps {
  playerId: string
  stream: MediaStream
  /** true quando o jogador está no raio de proximidade ou na mesma zona. */
  audible: boolean
}

/**
 * Um elemento <audio> por jogador remoto.
 *
 * O stream continua tocando mesmo quando o jogador está longe — apenas
 * mutamos o elemento. Isso evita pausar/retomar (e ser bloqueado pelo
 * navegador) toda vez que alguém entra ou sai da zona.
 */
function RemoteAudioStream({ playerId, stream, audible }: RemoteAudioStreamProps) {
  const audioRef = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    const element = audioRef.current
    if (!element) return

    element.srcObject = stream
    element.muted = !audible
    registerRemoteAudio(element)

    element.play().catch(() => reportAudioBlocked())

    return () => {
      unregisterRemoteAudio(element)
      element.pause()
      element.srcObject = null
    }
    // `audible` é aplicado no efeito abaixo; aqui só recriamos ao trocar stream.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream])

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = !audible
  }, [audible])

  return <audio ref={audioRef} autoPlay playsInline data-remote-audio={playerId} />
}

/**
 * Misturador de áudio remoto.
 *
 * Conectamos com todos os jogadores (para o vídeo aparecer sempre), mas só
 * liberamos o som de quem está "conectado" por proximidade/zona.
 */
export function RemoteAudioMixer() {
  const remoteStreams = useMediaStore((state) => state.remoteStreams)
  const connections = useGameStore((state) => state.connections)

  const audibleIds = new Set(connections.map((connection) => connection.id))

  return (
    <div className="hidden" aria-hidden="true">
      {Object.entries(remoteStreams).map(([playerId, stream]) => (
        <RemoteAudioStream
          key={playerId}
          playerId={playerId}
          stream={stream}
          audible={audibleIds.has(playerId)}
        />
      ))}
    </div>
  )
}
