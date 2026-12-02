import { io } from 'socket.io-client'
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

export const SERVER_URL = envUrl ?? `http://${host}:3001`

export const socket = io(SERVER_URL, {
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 700,
  reconnectionDelayMax: 4000,
  timeout: 8000,
})

/**
 * Pede para entrar na sala. O servidor responde com:
 *  - evento `init` (self + lista de jogadores) quando dá certo;
 *  - callback de ack com erro (timeout) quando não dá.
 *
 * Se o socket ainda não estiver conectado (ex.: usuário clicou muito rápido),
 * aguardamos o evento `connect` para enviar o join.
 */
export function joinRoom(name: string) {
  const attempt = () => {
    const current = useGameStore.getState()

    // Se o usuário desistiu (voltou para a tela inicial), não faz nada.
    if (current.status !== 'joining') return

    socket.timeout(6000).emit(
      'player:join',
      { name, micOn: current.micOn, camOn: current.camOn },
      (err: unknown) => {
        if (!err) return
        const store = useGameStore.getState()
        if (store.status === 'joining') {
          store.setError(
            `Não foi possível entrar na sala. O servidor está rodando em ${SERVER_URL}?`
          )
          store.setStatus('idle')
        }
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

/** Envia um movimento para o servidor (chamado ~15x/s pelo player local). */
export function sendMove(x: number, z: number, rotation: number) {
  if (!socket.connected) return
  socket.emit('player:move', { x, z, rotation })
}

/** Atualiza o estado de mic/câmera no servidor (a mídia em si vai via WebRTC). */
export function sendMediaState(micOn: boolean, camOn: boolean) {
  if (!socket.connected) return
  socket.emit('player:media', { micOn, camOn })
}

/** Envia uma mensagem de chat. */
export function sendChatMessage(text: string) {
  if (!socket.connected) return
  socket.emit('chat:message', { text })
}
