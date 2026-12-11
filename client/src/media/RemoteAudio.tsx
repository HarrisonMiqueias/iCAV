import { useEffect, useRef } from 'react'
import { useGameStore } from '../store'
import {
  registerRemoteAudio,
  reportAudioBlocked,
  reportAudioPlaying,
  unregisterRemoteAudio,
} from './audioUnlock'
import { resolvePlayerVolume, useMediaStore } from './mediaStore'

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
function RemoteAudioStream({
  playerId,
  stream,
  audible,
}: RemoteAudioStreamProps) {
  const audioRef = useRef<HTMLAudioElement>(null)

  // Volume geral × individual. O individual é resolvido pelo id atual e,
  // se ainda não houver ajuste nesta sessão, pelo nome salvo no localStorage.
  const remoteVolume = useMediaStore((state) => state.remoteVolume)
  const playerVolumes = useMediaStore((state) => state.playerVolumes)
  const playerVolumesByName = useMediaStore(
    (state) => state.playerVolumesByName
  )
  const playerName = useGameStore((state) => state.players[playerId]?.name)
  const volume =
    remoteVolume *
    resolvePlayerVolume(
      playerVolumes,
      playerVolumesByName,
      playerId,
      playerName
    )

  // O `play()` é assíncrono; guardamos o estado de audibilidade mais recente
  // para desmutar corretamente mesmo se ele mudar durante o await.
  const audibleRef = useRef(audible)
  audibleRef.current = audible

  // Só liberamos o som depois que a reprodução realmente começou. Sem isso,
  // o efeito de `audible` desmutaria no mesmo commit em que o play() começa,
  // anulando a estratégia de "autoplay mudo".
  const readyRef = useRef(false)

  useEffect(() => {
    const element = audioRef.current
    if (!element) return

    element.srcObject = stream
    element.volume = volume
    registerRemoteAudio(element)

    // Começamos SEMPRE mudos. Autoplay mudo é permitido por todos os
    // navegadores; só depois que o play() resolve nós desmutamos se o
    // jogador estiver no raio de voz. Isso elimina o falso aviso de
    // "o navegador bloqueou o áudio" ao entrar na sala.
    element.muted = true
    readyRef.current = false

    let cancelled = false

    // O evento `playing` cobre também o caso em que quem iniciou a reprodução
    // foi o `unlockRemoteAudio()` (clique/gesto), e não este efeito.
    const handlePlaying = () => {
      if (cancelled) return
      readyRef.current = true
      element.muted = !audibleRef.current
      if (!element.muted) reportAudioPlaying()
    }
    element.addEventListener('playing', handlePlaying)

    element
      .play()
      .then(() => {
        if (cancelled) return
        readyRef.current = true
        element.muted = !audibleRef.current
        if (!element.muted) reportAudioPlaying()
      })
      .catch((error: unknown) => {
        if (cancelled) return
        // AbortError = stream/elemento trocado no meio do play(); não é
        // bloqueio do navegador. Só o NotAllowedError merece o aviso.
        if ((error as { name?: string } | null)?.name === 'NotAllowedError') {
          reportAudioBlocked()
        }
      })

    return () => {
      cancelled = true
      readyRef.current = false
      element.removeEventListener('playing', handlePlaying)
      unregisterRemoteAudio(element)
      element.pause()
      element.srcObject = null
    }
  }, [stream])

  useEffect(() => {
    const element = audioRef.current
    if (!element) return

    // A primeira reprodução ainda está acontecendo; o handler acima aplica
    // `audibleRef.current` assim que ela começar.
    if (!readyRef.current) return

    if (element.paused) {
      // O navegador pode ter pausado o elemento (ex.: antes de um gesto).
      // Recomeçamos mudo e só desmutamos quando o play() for aceito.
      element.muted = true
      element
        .play()
        .then(() => {
          element.muted = !audibleRef.current
          if (!element.muted) reportAudioPlaying()
        })
        .catch((error: unknown) => {
          if ((error as { name?: string } | null)?.name === 'NotAllowedError') {
            reportAudioBlocked()
          }
        })
      return
    }

    element.muted = !audible
    if (!element.muted) reportAudioPlaying()
  }, [audible])

  // Volume efetivo (geral × individual) definido nos controles de áudio.
  useEffect(() => {
    const element = audioRef.current
    if (!element) return
    element.volume = Math.min(1, Math.max(0, volume))
  }, [volume])

  // Sem `autoPlay`: quem inicia é o efeito acima, já com o elemento mudo.
  return <audio ref={audioRef} playsInline data-remote-audio={playerId} />
}

/**
 * Misturador de áudio remoto.
 *
 * Conectamos com todos os jogadores (para o vídeo já estar pronto quando
 * alguém se aproximar), mas só liberamos o som de quem está "conectado" por
 * proximidade/zona.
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
