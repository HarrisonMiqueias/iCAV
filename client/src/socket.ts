import {
  Client,
  CloseCode,
  MatchMakeError,
  ServerError,
  type Room as ColyseusRoom,
} from '@colyseus/sdk'
import { localState } from './game/localState'
import { playCallSound } from './media/callSound'
import { useGameStore } from './store'

/**
 * ============================================================================
 *  Cliente Colyseus (singleton) + facade compatível com o contrato legado
 * ============================================================================
 *  A UI consome os mesmos eventos (`init`, `player:*`, `chat:message`) e chama
 *  os mesmos helpers (`sendMove`, `sendChatMessage`, ...).
 *  Por baixo, tudo trafega por uma sala Colyseus 0.18 (`itarget` / `convidados`):
 *
 *  - `socket` expõe `connected`, `id`, `on/off/once/emit` e `request`.
 *  - Estado autoritativo vive no servidor (`OfficeState`), e os eventos legados
 *    chegam como mensagens do room (capturados pelo wildcard `onMessage('*')`).
 *  - Reconexão automática do SDK (`allowReconnection`) mantém o mesmo sessionId.
 *    Se o SDK desistir com a página ainda viva, refazemos o join com o mesmo
 *    `CLIENT_ID`; o servidor retoma o assento e troca o id atomicamente.
 * ============================================================================
 */

const envUrl = import.meta.env.VITE_SERVER_URL as string | undefined

const host =
  typeof window !== 'undefined'
    ? window.location.hostname || 'localhost'
    : 'localhost'

const protocol =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? 'https:'
    : 'http:'

export const SERVER_URL = envUrl ?? `${protocol}//${host}:3001`

/**
 * Identificador efêmero desta página. Vive apenas na memória:
 * - sobrevive a reconexões (a página continua aberta), permitindo ao servidor
 *   retomar o assento sem anunciar "saiu/entrou";
 * - um reload ou outra aba gera um id novo (não rouba o assento de ninguém).
 */
export const CLIENT_ID = (() => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
})()

// Contrato compatível com o client legado: cada evento carrega um payload
// próprio, então o listener genérico é tipado de forma permissiva para aceitar as
// assinaturas específicas registradas por hooks/componentes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Listener = (...args: any[]) => void

const listeners = new Map<string, Set<Listener>>()

function on(event: string, listener: Listener) {
  let set = listeners.get(event)
  if (!set) {
    set = new Set()
    listeners.set(event, set)
  }
  set.add(listener)
  return socket
}

function off(event: string, listener?: Listener) {
  if (!listener) {
    listeners.delete(event)
    return socket
  }
  const set = listeners.get(event)
  if (!set) return socket
  set.delete(listener)
  if (set.size === 0) listeners.delete(event)
  return socket
}

function once(event: string, listener: Listener) {
  const wrapper: Listener = (...args) => {
    off(event, wrapper)
    listener(...args)
  }
  return on(event, wrapper)
}

/** Entrega um evento local (incoming do servidor ou evento do transporte). */
function dispatch(event: string, ...args: unknown[]) {
  const set = listeners.get(event)
  if (!set || set.size === 0) return
  for (const listener of [...set]) {
    try {
      listener(...args)
    } catch (error) {
      console.error(`[socket] listener "${event}" falhou:`, error)
    }
  }
}

const client = new Client(SERVER_URL)

/** Sala Colyseus ativa (null antes de entrar ou enquanto reconecta). */
let currentRoom: ColyseusRoom | null = null

/** Transporte aberto na sala atual (falso em queda/reconexão). */
let transportConnected = false

/** Resultado do último probe HTTP em `/health` (usado fora de sala). */
let probedOnline = false
let probePromise: Promise<boolean> | null = null

/** Auto-rejoin por `clientId` quando o SDK desiste de reconectar. */
let rejoinTimer: ReturnType<typeof setTimeout> | undefined
let rejoinAttempts = 0
let rejoinInFlight = false

function isRoomOpen(): boolean {
  return Boolean(currentRoom && currentRoom.connection?.isOpen)
}

function clearRejoin() {
  if (rejoinTimer !== undefined) {
    clearTimeout(rejoinTimer)
    rejoinTimer = undefined
  }
  rejoinAttempts = 0
}

function joinOptions(includeResume: boolean) {
  const store = useGameStore.getState()
  return {
    name: store.selfName,
    room: store.selfRoom,
    password: store.selfRoomPassword,
    clientId: CLIENT_ID,
    gender: store.selfGender,
    micOn: store.micOn,
    camOn: store.camOn,
    screenOn: store.screenOn,
    ...(includeResume
      ? {
          resume: {
            x: localState.x,
            z: localState.z,
            rotation: localState.rotation,
            seatId: localState.seatId,
          },
        }
      : {}),
  }
}

/**
 * Faz o matchmake+join com timeout. Se o timeout vencer e a conexão resolver
 * depois, a sala tardia é fechada imediatamente para não vazar conexão.
 */
async function joinWithTimeout(
  roomName: string,
  options: Record<string, unknown>,
  timeoutMs: number
): Promise<ColyseusRoom> {
  let abandoned = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const pending = client.joinOrCreate(roomName, options)
  // Evita rejeição não tratada quando o timeout vence antes do join.
  pending.then(
    (room) => {
      if (abandoned) void room.leave(true).catch(() => {})
    },
    () => {
      /* erro tratado pelo Promise.race abaixo */
    }
  )

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      abandoned = true
      reject(new Error('Tempo esgotado ao entrar na sala.'))
    }, timeoutMs)
  })

  try {
    return await Promise.race([pending, timeout])
  } catch (error) {
    abandoned = true
    throw error
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

function bindRoom(room: ColyseusRoom) {
  room.onMessage(
    '*',
    (messageType: string | number, payload: unknown) => {
      const type = String(messageType)
      if (type.startsWith('__')) return
      dispatch(type, payload)
    }
  )

  room.onError((code, message) => {
    console.warn('[colyseus] erro na sala:', code, message)
    dispatch(
      'connect_error',
      new Error(message || `Erro do servidor (${code}).`)
    )
  })

  room.onDrop((code, reason) => {
    if (currentRoom !== room) return
    transportConnected = false
    probedOnline = false
    dispatch('disconnect', { code, reason })
  })

  room.onReconnect(() => {
    if (currentRoom !== room) return
    transportConnected = true
    probedOnline = true
    // Re-sincroniza a lista de jogadores após a retomada do mesmo sessionId.
    room.send('player:sync')
    dispatch('connect')
  })

  room.onLeave((code) => {
    if (currentRoom !== room) return
    currentRoom = null
    const wasConnected = transportConnected
    transportConnected = false
    probedOnline = false

    if (wasConnected) dispatch('disconnect', { code })

    const store = useGameStore.getState()
    if (store.status !== 'online') return
    // Saída consentida não deve ser retomada.
    if (code === CloseCode.CONSENTED) return
    scheduleRejoin(0)
  })
}

function scheduleRejoin(delay: number) {
  if (rejoinTimer !== undefined || rejoinInFlight) return
  const store = useGameStore.getState()
  if (store.status !== 'online' || !store.selfName) return

  rejoinTimer = setTimeout(() => {
    rejoinTimer = undefined
    void runRejoin()
  }, delay)
}

async function runRejoin() {
  if (rejoinInFlight) return
  const store = useGameStore.getState()
  if (store.status !== 'online' || !store.selfName) return

  rejoinInFlight = true
  let retry = false

  try {
    const room = await joinWithTimeout(
      store.selfRoom,
      joinOptions(true),
      15000
    )

    const latest = useGameStore.getState()
    if (latest.status !== 'online') {
      void room.leave(true).catch(() => {})
      return
    }

    bindRoom(room)
    currentRoom = room
    transportConnected = true
    probedOnline = true
    rejoinAttempts = 0

    room.send('player:sync')
    dispatch('connect')
  } catch {
    const latest = useGameStore.getState()
    if (latest.status === 'online') retry = true
  } finally {
    rejoinInFlight = false
  }

  if (retry) {
    const latest = useGameStore.getState()
    if (latest.status !== 'online') return
    rejoinAttempts += 1
    const delay = Math.min(
      5000,
      500 * 2 ** Math.min(rejoinAttempts - 1, 4)
    )
    scheduleRejoin(delay)
  }
}

function networkJoinError(): string {
  return (
    `Não foi possível entrar na sala (${SERVER_URL}). Se o servidor estiver ` +
    'hibernando no plano free do Render, aguarde ~1 minuto e tente novamente.'
  )
}

async function performInitialJoin(
  name: string,
  roomName: string,
  password: string
) {
  const store = useGameStore.getState()
  if (store.status !== 'joining') return

  try {
    const room = await joinWithTimeout(
      roomName,
      {
        name,
        room: roomName,
        password,
        clientId: CLIENT_ID,
        gender: store.selfGender,
        micOn: store.micOn,
        camOn: store.camOn,
        screenOn: store.screenOn,
      },
      15000
    )

    const current = useGameStore.getState()
    if (current.status !== 'joining') {
      void room.leave(true).catch(() => {})
      return
    }

    bindRoom(room)
    currentRoom = room
    transportConnected = true
    probedOnline = true
    clearRejoin()

    // Pede a lista inicial (`init`) depois que os listeners já estão ativos.
    room.send('player:sync')
  } catch (error) {
    const current = useGameStore.getState()
    if (current.status !== 'joining') return

    if (error instanceof MatchMakeError || error instanceof ServerError) {
      current.setError(
        error.message || 'Não foi possível entrar na sala.'
      )
      current.setStatus('idle')
      return
    }

    probedOnline = false
    current.setError(networkJoinError())
    current.setStatus('idle')
  }
}

interface SocketFacade {
  readonly connected: boolean
  readonly id: string | null
  on(event: string, listener: Listener): SocketFacade
  off(event: string, listener?: Listener): SocketFacade
  once(event: string, listener: Listener): SocketFacade
  emit(
    event: string,
    payload?: unknown,
    ack?: (error: Error | null, response?: unknown) => void
  ): void
  connect(): Promise<boolean>
  request<T = unknown>(
    event: string,
    payload?: unknown,
    timeout?: number
  ): Promise<T>
}

function socketRequest<T>(
  event: string,
  payload?: unknown,
  timeout = 5000
): Promise<T> {
  const room = currentRoom
  if (!room || !room.connection?.isOpen) {
    return Promise.reject(new Error('Sem conexão com o servidor.'))
  }
  return room.request(event, payload ?? {}, { timeout }) as Promise<T>
}

function probeServer(): Promise<boolean> {
  if (probePromise) return probePromise

  probePromise = (async () => {
    try {
      if (typeof fetch !== 'function') {
        throw new Error('fetch indisponível')
      }
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null
      const timer = setTimeout(() => controller?.abort(), 20000)
      try {
        const base = SERVER_URL.replace(/\/+$/, '')
        const response = await fetch(`${base}/health`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller?.signal,
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
      } finally {
        clearTimeout(timer)
      }
      probedOnline = true
      dispatch('connect')
      return true
    } catch (error) {
      probedOnline = false
      dispatch('connect_error', error)
      return false
    } finally {
      probePromise = null
    }
  })()

  return probePromise
}

export const socket: SocketFacade = {
  get connected() {
    if (currentRoom) return Boolean(currentRoom.connection?.isOpen)
    return probedOnline
  },

  get id() {
    return currentRoom?.sessionId ?? null
  },

  on,
  off,
  once,

  emit(event, payload, ack) {
    let body = payload
    let callback = ack
    if (typeof payload === 'function') {
      callback = payload as (error: Error | null, response?: unknown) => void
      body = undefined
    }

    const room = currentRoom
    if (!room || !room.connection?.isOpen) {
      if (callback) {
        queueMicrotask(() => callback!(new Error('Sem conexão.')))
      }
      return
    }

    if (!callback) {
      try {
        room.send(event, body)
      } catch (error) {
        console.warn(`[socket] envio "${event}" falhou:`, error)
      }
      return
    }

    socketRequest(event, body, 5000).then(
      (response) => callback!(null, response),
      (error: unknown) =>
        callback!(
          error instanceof Error ? error : new Error(String(error))
        )
    )
  },

  connect() {
    if (isRoomOpen()) return Promise.resolve(true)
    return probeServer()
  },

  request: socketRequest,
}

/**
 * Pede para entrar na sala. O servidor responde com o evento `init`
 * (self + lista de jogadores). Erros de negócio (senha/sala) chegam como
 * `MatchMakeError` e são exibidos na tela inicial.
 */
export function joinRoom(name: string, room: string, password: string) {
  const attempt = () => {
    const current = useGameStore.getState()
    if (current.status !== 'joining') return
    void performInitialJoin(name, room, password)
  }

  if (socket.connected) {
    attempt()
  } else {
    void socket.connect()
    socket.once('connect', attempt)
  }
}

/**
 * Sai da sala e volta para a tela inicial.
 *
 * Avisa o servidor, fecha a sala Colyseus e reseta o estado local. O
 * indicador de servidor permanece conectado para a próxima entrada.
 */
export function leaveRoom() {
  clearRejoin()
  const room = currentRoom
  currentRoom = null
  transportConnected = false
  probedOnline = true

  if (room) {
    try {
      if (room.connection?.isOpen) room.send('player:leave')
    } catch {
      /* sala já fechando */
    }
    void room.leave(true).catch(() => {})
  }

  useGameStore.getState().leaveRoom()
}

/** Envia um movimento para o servidor (chamado ~15x/s pelo player local). */
export function sendMove(x: number, z: number, rotation: number) {
  if (!isRoomOpen()) return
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
  if (!isRoomOpen()) return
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
  if (!isRoomOpen() || !targetId) return

  const now = Date.now()
  if (now - lastCallAt < 1500) return
  lastCallAt = now

  playCallSound()
  socket.emit('player:call', { targetId })
}

/** Bate em outro jogador: o alvo cai por 5s e depois se levanta. */
export function hitPlayer(targetId: string) {
  if (!isRoomOpen() || !targetId) return
  socket.emit('player:hit', { targetId })
}

/** Pede para o avatar se agachar e deixar um bolo no chão (Shift + Y). */
export function poopPlayer() {
  if (!isRoomOpen()) return
  socket.emit('player:poop')
}

/** Atualiza o estado de mic/câmera/tela no servidor (a mídia vai via LiveKit). */
export function sendMediaState(
  micOn: boolean,
  camOn: boolean,
  screenOn: boolean
) {
  if (!isRoomOpen()) return
  socket.emit('player:media', { micOn, camOn, screenOn })
}

/**
 * Pede ao servidor para desligar o microfone de outro jogador **para todos**.
 */
export function forceMutePlayer(targetId: string) {
  if (!isRoomOpen() || !targetId) return
  socket.emit('player:force-mute', { targetId })
}

/** Envia uma mensagem de chat. */
export function sendChatMessage(text: string) {
  if (!isRoomOpen()) return
  socket.emit('chat:message', { text })
}
