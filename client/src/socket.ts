import { io } from 'socket.io-client'
import { useBattleshipStore } from './battleshipStore'
import { playCallSound } from './media/callSound'
import { useGameStore } from './store'

/**
 * ============================================================================
 *  Cliente Socket.io (singleton)
 * ============================================================================
 *  - autoConnect: false → conectamos explicitamente no primeiro render.
 *  - O endereço pode ser trocado via variável de ambiente VITE_SERVER_URL.
 *  - Se você abrir o app a partir de outro dispositivo da rede, o hostname é
 *    reaproveitado (ex.: http://192.168.0.10:3001).
 * ============================================================================
 */

const envUrl = import.meta.env.VITE_SERVER_URL as string | undefined

const host =
  typeof window !== 'undefined' ? window.location.hostname || 'localhost' : 'localhost'

// Em produção o backend fica em outro domínio (ex.: Render) e a URL chega por
// `VITE_SERVER_URL`. O fallback abaixo serve para o dev local; ele reaproveita
// o protocolo da página para não gerar mixed content se o build rodar em HTTPS.
const protocol =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? 'https:'
    : 'http:'

export const SERVER_URL = envUrl ?? `${protocol}//${host}:3001`

/**
 * Identificador efêmero desta página. Vive apenas na memória:
 * - sobrevive às reconexões do Socket.io (a página continua aberta), o que
 *   permite ao servidor retomar o assento sem anunciar "saiu/entrou";
 * - um reload ou outra aba gera um id novo (não rouba o assento de ninguém).
 */
export const CLIENT_ID = (() => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
})()

export const socket = io(SERVER_URL, {
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  // O plano free do Render hiberna: dê tempo para a instância acordar.
  timeout: 20000,
})

/**
 * Pede para entrar na sala. O servidor responde com:
 *  - evento `init` (self + lista de jogadores) quando dá certo;
 *  - callback de ack com erro (timeout) quando não dá.
 *
 * Se o socket ainda não estiver conectado (ex.: usuário clicou muito rápido),
 * aguardamos o evento `connect` para enviar o join.
 */
export function joinRoom(name: string, room: string, password: string) {
  const attempt = () => {
    const current = useGameStore.getState()

    // Se o usuário desistiu (voltou para a tela inicial), não faz nada.
    if (current.status !== 'joining') return

    socket.timeout(15000).emit(
      'player:join',
      {
        name,
        room,
        password,
        clientId: CLIENT_ID,
        gender: current.selfGender,
        micOn: current.micOn,
        camOn: current.camOn,
        screenOn: current.screenOn,
      },
      (err: unknown, response?: { ok?: boolean; error?: string }) => {
        const store = useGameStore.getState()
        if (store.status !== 'joining') return

        // Recusa de negócio do servidor (sala inválida ou senha incorreta).
        if (!err && response?.ok === false) {
          store.setError(response.error ?? 'Não foi possível entrar na sala.')
          store.setStatus('idle')
          return
        }

        if (!err) return

        store.setError(
          `Não foi possível entrar na sala (${SERVER_URL}). Se o servidor estiver hibernando no plano free do Render, aguarde ~1 minuto e tente novamente.`
        )
        store.setStatus('idle')
      }
    )
  }

  if (socket.connected) {
    attempt()
  } else {
    socket.connect()
    socket.once('connect', attempt)
  }
}

/**
 * Sai da sala e volta para a tela inicial.
 *
 * Avisa o servidor (para os outros jogadores verem a saída na hora) e reseta
 * o estado local. O socket continua conectado, então a próxima entrada é
 * imediata e o indicador "Servidor conectado" não pisca. O abandono do
 * `GameView` faz o `useWebRTC` parar as faixas e fechar as conexões.
 */
export function leaveRoom() {
  if (socket.connected) socket.emit('player:leave')
  useBattleshipStore.getState().closeMatch()
  useGameStore.getState().leaveRoom()
}

/** Envia um movimento para o servidor (chamado ~15x/s pelo player local). */
export function sendMove(x: number, z: number, rotation: number) {
  if (!socket.connected) return
  socket.emit('player:move', { x, z, rotation })
}

/**
 * Informa que o jogador sentou/levantou (seatId = null quando está de pé)
 * e envia a posição/rotação correspondente para os outros clientes.
 */
export function sendSeat(
  seatId: string | null,
  x: number,
  z: number,
  rotation: number
) {
  if (!socket.connected) return
  socket.emit('player:sit', { seatId, x, z, rotation })
}

// Cooldown local alinhado ao do servidor (evita som repetido em cliques rápidos).
let lastCallAt = 0

/**
 * Acena para um jogador específico: o avatar faz o aceno para todos; quem
 * acenou e o jogador escolhido ouvem o som de chamada, mas só o escolhido
 * recebe o aviso visual.
 */
export function callPlayer(targetId: string) {
  if (!socket.connected || !targetId) return

  const now = Date.now()
  if (now - lastCallAt < 1500) return
  lastCallAt = now

  // O autor do aceno também escuta o som, na hora do clique.
  playCallSound()
  socket.emit('player:call', { targetId })
}

/** Bate em outro jogador: o alvo cai por 5s e depois se levanta. */
export function hitPlayer(targetId: string) {
  if (!socket.connected || !targetId) return
  socket.emit('player:hit', { targetId })
}

/** Pede para o avatar se agachar e deixar um bolo no chão (Shift + Y). */
export function poopPlayer() {
  if (!socket.connected) return
  socket.emit('player:poop')
}

/** Atualiza o estado de mic/câmera/tela no servidor (a mídia vai via WebRTC). */
export function sendMediaState(
  micOn: boolean,
  camOn: boolean,
  screenOn: boolean
) {
  if (!socket.connected) return
  socket.emit('player:media', { micOn, camOn, screenOn })
}

/**
 * Pede ao servidor para desligar o microfone de outro jogador **para todos**.
 *
 * O servidor marca o alvo como `micOn=false` e envia um evento só para ele,
 * que desliga a faixa de áudio de verdade. O alvo pode religar o microfone
 * depois pelo próprio botão.
 */
export function forceMutePlayer(targetId: string) {
  if (!socket.connected || !targetId) return
  socket.emit('player:force-mute', { targetId })
}

/** Envia uma mensagem de chat. */
export function sendChatMessage(text: string) {
  if (!socket.connected) return
  socket.emit('chat:message', { text })
}

// ---------------------------------------------------------------------------
// Batalha Naval
// ---------------------------------------------------------------------------

/** Convida um jogador da mesma sala para uma partida 1x1. */
export function inviteBattleship(targetId: string) {
  if (!socket.connected || !targetId) return

  socket.timeout(5000).emit(
    'battleship:invite',
    { targetId },
    (err: unknown, response?: { ok?: boolean; error?: string }) => {
      const store = useBattleshipStore.getState()
      if (err) {
        store.setNotice('Não foi possível enviar o convite. Tente novamente.')
        return
      }
      if (response?.ok === false) {
        store.setNotice(response.error ?? 'Não foi possível enviar o convite.')
        return
      }
      if (response?.ok) {
        const player = useGameStore.getState().players[targetId]
        store.setInviteSent({
          id: targetId,
          name: player?.name ?? 'Jogador',
          color: player?.color,
        })
      }
    }
  )
}

/** Aceita ou recusa um convite recebido. */
export function respondBattleshipInvite(fromId: string, accept: boolean) {
  if (!socket.connected || !fromId) return

  socket.timeout(5000).emit(
    'battleship:invite-response',
    { fromId, accept },
    (err: unknown, response?: { ok?: boolean; error?: string }) => {
      const store = useBattleshipStore.getState()
      store.dismissInvite()
      if (err) {
        store.setNotice('O convite expirou.')
        return
      }
      if (response?.ok === false) {
        store.setNotice(response.error ?? 'O convite expirou.')
      }
    }
  )
}

/** Cancela um convite enviado que ainda não foi respondido. */
export function cancelBattleshipInvite(targetId: string) {
  useBattleshipStore.getState().clearInviteSent()
  if (!socket.connected || !targetId) return
  socket.emit('battleship:invite-cancel', { targetId })
}

/** Confirma a frota posicionada. */
export function placeBattleshipFleet(
  matchId: string,
  ships: Array<{ id: string; cells: Array<{ x: number; y: number }> }>
) {
  if (!socket.connected || !matchId) return

  socket.timeout(5000).emit(
    'battleship:place',
    { matchId, ships },
    (err: unknown, response?: { ok?: boolean; error?: string }) => {
      if (err) {
        useBattleshipStore
          .getState()
          .setNotice('Não foi possível confirmar a frota. Tente novamente.')
        return
      }
      if (response?.ok === false) {
        useBattleshipStore
          .getState()
          .setNotice(response.error ?? 'Posicionamento inválido.')
      }
    }
  )
}

/** Atira em uma célula do tabuleiro do oponente. */
export function fireBattleship(matchId: string, x: number, y: number) {
  if (!socket.connected || !matchId) return

  socket.timeout(5000).emit(
    'battleship:fire',
    { matchId, x, y },
    (err: unknown, response?: { ok?: boolean; error?: string }) => {
      if (err) return
      if (response?.ok === false) {
        useBattleshipStore
          .getState()
          .setNotice(response.error ?? 'Não foi possível atirar.')
      }
    }
  )
}

/** Abandona a partida atual (vitória do oponente). */
export function leaveBattleship() {
  if (socket.connected) socket.emit('battleship:leave')
  useBattleshipStore.getState().closeMatch()
}
