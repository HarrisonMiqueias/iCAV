import { useEffect } from 'react'
import { triggerKnock, triggerPunch } from '../game/knock'
import { localState } from '../game/localState'
import { triggerPoop } from '../game/poop'
import { triggerWave } from '../game/wave'
import { playCallSound } from '../media/callSound'
import { setMicEnabled } from '../media/webrtc'
import { CLIENT_ID, socket, SERVER_URL } from '../socket'
import { roomLabel, useGameStore } from '../store'
import type { ChatMessage, PlayerState } from '../types'

interface PasswordCredentialLike {
  id: string
  password: string
  name?: string
}

interface PasswordCredentialConstructor {
  new (data: PasswordCredentialLike): Credential
}

/**
 * Pede ao gerenciador de senhas do navegador para salvar as credenciais da
 * sala. Necessário em logins SPA (sem navegação/recarregamento), como no
 * Opera GX, que só abriria o aviso de salvar com a Credential Management API.
 */
function offerToSaveRoomPassword(username: string, password: string, room: string) {
  if (!password || typeof window === 'undefined' || !window.isSecureContext) {
    return
  }

  const Ctor = (
    window as unknown as { PasswordCredential?: PasswordCredentialConstructor }
  ).PasswordCredential
  const credentials = navigator.credentials

  if (!Ctor || !credentials || typeof credentials.store !== 'function') return

  try {
    const credential = new Ctor({
      id: username,
      password,
      name: `iCAV · ${roomLabel(room)}`,
    })
    void credentials.store(credential).catch(() => {
      /* usuário cancelou ou o navegador não suporta: segue sem salvar */
    })
  } catch {
    /* API indisponível ou contexto inválido: não bloqueia a entrada */
  }
}

interface InitPayload {
  self: PlayerState
  players: PlayerState[]
  room?: string
  poops?: Array<{
    id: string
    x: number
    z: number
    by?: string
    remainingMs: number
  }>
}

/**
 * ============================================================================
 *  Ponte Socket.io -> Store
 * ============================================================================
 *  Registra os listeners uma única vez (App monta este hook) e mantém o store
 *  sincronizado com o servidor. Também cuida da reconexão automática:
 *  se o socket cair e voltar, reenviamos o `player:join` com o mesmo nome.
 * ============================================================================
 */
export function useSocketBridge() {
  useEffect(() => {
    const onInit = (payload: InitPayload) => {
      if (!payload?.self) return
      const store = useGameStore.getState()
      const players = payload.players ?? []

      // Entrada nova (não reconexão) em sala com senha: oferece salvar no
      // gerenciador de senhas do navegador.
      if (store.status !== 'online' && store.selfRoomPassword) {
        offerToSaveRoomPassword(
          store.selfName,
          store.selfRoomPassword,
          payload.room ?? store.selfRoom
        )
      }

      store.enterRoom(payload.self, players, payload.room)
      // Retoma quedas em andamento (ex.: quem entrou no meio dos 5 segundos).
      for (const player of players) {
        if ((player.knockedMs ?? 0) > 0) {
          triggerKnock(player.id, player.knockedMs)
        }
      }
      // Retoma bolos ativos no chão com o tempo restante.
      useGameStore.getState().syncPoops(payload.poops ?? [])
    }

    const onPlayerJoined = (payload: { player: PlayerState }) => {
      if (!payload?.player) return
      const store = useGameStore.getState()
      store.addPlayer(payload.player)
      if ((payload.player.knockedMs ?? 0) > 0) {
        triggerKnock(payload.player.id, payload.player.knockedMs)
      }
    }

    /**
     * O mesmo jogador reconectou e o servidor manteve o assento, só trocando
     * o id do socket. A troca é atômica para não piscar na cena nem no chat.
     */
    const onPlayerRejoined = (payload: {
      previousId?: string
      player?: PlayerState
    }) => {
      if (!payload?.previousId || !payload?.player) return
      useGameStore
        .getState()
        .replacePlayer(payload.previousId, payload.player)
      if ((payload.player.knockedMs ?? 0) > 0) {
        triggerKnock(payload.player.id, payload.player.knockedMs)
      }
    }

    const onPlayerMoved = (payload: {
      id: string
      x: number
      z: number
      rotation: number
    }) => {
      if (!payload?.id) return
      useGameStore
        .getState()
        .applyMove(payload.id, payload.x, payload.z, payload.rotation)
    }

    const onPlayerSeated = (payload: {
      id: string
      seatId?: string | null
      x: number
      z: number
      rotation: number
    }) => {
      if (!payload?.id) return
      useGameStore
        .getState()
        .applySeat(
          payload.id,
          payload.seatId ?? null,
          Number(payload.x),
          Number(payload.z),
          Number(payload.rotation)
        )
    }

    const onPlayerWaved = (payload: { id: string; targetId?: string }) => {
      if (!payload?.id) return
      triggerWave(payload.id)
    }

    /**
     * Só chega ao jogador chamado (o servidor envia com `io.to(targetId)`).
     * Aqui toca o som e aparece o aviso "Fulano está te chamando".
     */
    const onPlayerCalled = (payload: {
      from: string
      name: string
      color?: string
    }) => {
      if (!payload?.name) return
      playCallSound()
      useGameStore.getState().setCallNotice({
        id: Date.now(),
        name: payload.name,
        color: payload.color,
      })
    }

    const onPlayerKnocked = (payload: {
      id: string
      by?: string
      durationMs?: number
    }) => {
      if (!payload?.id) return
      triggerKnock(payload.id, payload.durationMs ?? 5000)
      const selfId = useGameStore.getState().selfId
      if (payload.by && payload.by !== selfId) {
        triggerPunch(payload.by)
      }
    }

    const onPlayerPooped = (payload: {
      id: string
      poopId: string
      x: number
      z: number
      durationMs?: number
    }) => {
      if (!payload?.id || !payload?.poopId) return
      triggerPoop(payload)
    }

    const onPoopRemoved = (payload: { id: string }) => {
      if (payload?.id) useGameStore.getState().removePoop(payload.id)
    }

    const onPlayerMedia = (payload: {
      id: string
      micOn: boolean
      camOn: boolean
      screenOn: boolean
    }) => {
      if (!payload?.id) return
      useGameStore
        .getState()
        .applyMedia(
          payload.id,
          payload.micOn,
          payload.camOn,
          payload.screenOn ?? false
        )
    }

    const onPlayerLeft = (payload: { id: string }) => {
      if (payload?.id) useGameStore.getState().removePlayer(payload.id)
    }

    /**
     * Outro jogador desligou o nosso microfone para a sala inteira.
     *
     * O servidor já marcou `micOn=false` no estado de todos; aqui desligamos
     * a faixa de áudio local de verdade (o mesmo caminho do botão de mic).
     */
    const onForcedMute = () => {
      const store = useGameStore.getState()
      if (store.status !== 'online' || !store.micOn) return
      void setMicEnabled(false)
    }

    const onChatMessage = (message: ChatMessage) => {
      if (message?.id) useGameStore.getState().addMessage(message)
    }

    // Reconexão: o servidor mantém o assento em carência, então reenviamos o
    // join com o mesmo `clientId` para retomá-lo sem anunciar no chat.
    const onConnect = () => {
      const store = useGameStore.getState()
      if (store.status === 'online' && store.selfName) {
        socket.emit('player:join', {
          name: store.selfName,
          room: store.selfRoom,
          password: store.selfRoomPassword,
          clientId: CLIENT_ID,
          gender: store.selfGender,
          micOn: store.micOn,
          camOn: store.camOn,
          screenOn: store.screenOn,
          resume: {
            x: localState.x,
            z: localState.z,
            rotation: localState.rotation,
            seatId: localState.seatId,
          },
        })
      }
    }

    const onConnectError = () => {
      const store = useGameStore.getState()
      if (store.status === 'joining') {
        store.setError(
          `Servidor indisponível em ${SERVER_URL}. ` +
            (import.meta.env.DEV
              ? 'Rode "npm run dev" na pasta /server e tente novamente.'
              : 'Confira se o serviço do Render está no ar e se VITE_SERVER_URL foi definido no build — depois refaça o deploy.')
        )
        store.setStatus('idle')
      }
    }

    socket.on('init', onInit)
    socket.on('player:joined', onPlayerJoined)
    socket.on('player:rejoined', onPlayerRejoined)
    socket.on('player:moved', onPlayerMoved)
    socket.on('player:seated', onPlayerSeated)
    socket.on('player:waved', onPlayerWaved)
    socket.on('player:called', onPlayerCalled)
    socket.on('player:knocked', onPlayerKnocked)
    socket.on('player:pooped', onPlayerPooped)
    socket.on('poop:removed', onPoopRemoved)
    socket.on('player:media', onPlayerMedia)
    socket.on('player:force-mute', onForcedMute)
    socket.on('player:left', onPlayerLeft)
    socket.on('chat:message', onChatMessage)
    socket.on('connect', onConnect)
    socket.on('connect_error', onConnectError)

    if (!socket.connected) socket.connect()

    return () => {
      socket.off('init', onInit)
      socket.off('player:joined', onPlayerJoined)
      socket.off('player:rejoined', onPlayerRejoined)
      socket.off('player:moved', onPlayerMoved)
      socket.off('player:seated', onPlayerSeated)
      socket.off('player:waved', onPlayerWaved)
      socket.off('player:called', onPlayerCalled)
      socket.off('player:knocked', onPlayerKnocked)
      socket.off('player:pooped', onPlayerPooped)
      socket.off('poop:removed', onPoopRemoved)
      socket.off('player:media', onPlayerMedia)
      socket.off('player:force-mute', onForcedMute)
      socket.off('player:left', onPlayerLeft)
      socket.off('chat:message', onChatMessage)
      socket.off('connect', onConnect)
      socket.off('connect_error', onConnectError)
    }
  }, [])
}
