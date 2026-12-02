import { create } from 'zustand'
import type { ChatMessage, Connection, PlayerState, Zone } from './types'
import { teleportLocal } from './game/localState'

/**
 * ============================================================================
 *  Store global (Zustand)
 * ============================================================================
 *  Guarda SOMENTE estado que a UI e a cena precisam observar:
 *   - quem está na sala e onde está (posição vinda do servidor);
 *   - conexões de proximidade calculadas;
 *   - chat, estado do microfone/câmera e status da sessão.
 *
 *  A posição do jogador LOCAL fica em `game/localState.ts` (fora do React),
 *  porque muda a 60 FPS.
 * ============================================================================
 */

export type GameStatus = 'idle' | 'joining' | 'online'

interface GameStore {
  status: GameStatus
  /** ID de socket do jogador local (definido pelo servidor). */
  selfId: string | null
  /** Nome digitado na tela inicial. */
  selfName: string
  /** Todos os jogadores, indexados por id. Inclui o próprio jogador. */
  players: Record<string, PlayerState>
  messages: ChatMessage[]
  connections: Connection[]
  /** Zona privada onde o jogador local está agora (ou null). */
  selfZone: Zone | null
  chatOpen: boolean
  /** Mensagens novas recebidas com o chat fechado (badge no botão). */
  unread: number
  micOn: boolean
  camOn: boolean
  /** true enquanto o jogador local compartilha a tela. */
  screenOn: boolean
  /** Mensagem de erro exibida na tela inicial. */
  error: string | null

  // ---- ações -------------------------------------------------------------
  setStatus: (status: GameStatus) => void
  setSelfName: (name: string) => void
  setError: (error: string | null) => void
  enterRoom: (self: PlayerState, players: PlayerState[]) => void
  applyMove: (id: string, x: number, z: number, rotation: number) => void
  applyMedia: (
    id: string,
    micOn: boolean,
    camOn: boolean,
    screenOn: boolean
  ) => void
  addPlayer: (player: PlayerState) => void
  removePlayer: (id: string) => void
  addMessage: (message: ChatMessage) => void
  setConnections: (connections: Connection[]) => void
  setSelfZone: (zone: Zone | null) => void
  toggleChat: () => void
  setChatOpen: (open: boolean) => void
  setMicOn: (on: boolean) => void
  setCamOn: (on: boolean) => void
  setScreenOn: (on: boolean) => void
}

function toRecord(players: PlayerState[]): Record<string, PlayerState> {
  return Object.fromEntries(players.map((player) => [player.id, player]))
}

export const useGameStore = create<GameStore>((set) => ({
  status: 'idle',
  selfId: null,
  selfName: '',
  players: {},
  messages: [],
  connections: [],
  selfZone: null,
  chatOpen: false,
  unread: 0,
  micOn: true,
  camOn: true,
  screenOn: false,
  error: null,

  setStatus: (status) => set({ status }),
  setSelfName: (selfName) => set({ selfName }),
  setError: (error) => set({ error }),

  /**
   * Chamado quando o servidor responde com o evento `init`.
   * Também reposiciona o jogador local (spawn/teleporte).
   */
  enterRoom: (self, players) =>
    set((state) => {
      // Preserva o nome que o usuário digitou (o servidor pode ter sanitizado).
      const normalizedSelf: PlayerState = {
        ...self,
        name: self.name || state.selfName,
      }

      // Só teleporta quando realmente é uma entrada nova (evita "puxão"
      // quando o servidor reenvia o init após reconexão).
      if (state.selfId !== normalizedSelf.id) {
        teleportLocal(normalizedSelf.x, normalizedSelf.z, normalizedSelf.rotation)
      }

      return {
        status: 'online',
        selfId: normalizedSelf.id,
        selfName: normalizedSelf.name,
        players: toRecord(players.map((p) => (p.id === self.id ? normalizedSelf : p))),
        micOn: normalizedSelf.micOn,
        camOn: normalizedSelf.camOn,
        screenOn: normalizedSelf.screenOn ?? false,
        error: null,
        // Limpa conexões antigas (reconexão); o hook de proximidade
        // recalcula tudo no próximo tick.
        connections: [],
        selfZone: null,
      }
    }),

  applyMove: (id, x, z, rotation) =>
    set((state) => {
      const player = state.players[id]
      if (!player) return {}

      // Evita criar um novo objeto (e re-render) se nada mudou.
      if (player.x === x && player.z === z && player.rotation === rotation) {
        return {}
      }

      return {
        players: {
          ...state.players,
          [id]: { ...player, x, z, rotation },
        },
      }
    }),

  applyMedia: (id, micOn, camOn, screenOn) =>
    set((state) => {
      const player = state.players[id]
      if (!player) return {}
      if (
        player.micOn === micOn &&
        player.camOn === camOn &&
        player.screenOn === screenOn
      ) {
        return {}
      }

      return {
        players: {
          ...state.players,
          [id]: { ...player, micOn, camOn, screenOn },
        },
      }
    }),

  addPlayer: (player) =>
    set((state) => ({
      players: { ...state.players, [player.id]: player },
    })),

  removePlayer: (id) =>
    set((state) => {
      if (!state.players[id]) return {}
      const players = { ...state.players }
      delete players[id]
      return {
        players,
        connections: state.connections.filter((c) => c.id !== id),
      }
    }),

  addMessage: (message) =>
    set((state) => {
      // Proteção contra duplicatas (ex.: reconexão).
      if (state.messages.some((m) => m.id === message.id)) return {}

      const messages = [...state.messages, message]
      // Mantém o histórico enxuto.
      if (messages.length > 150) messages.splice(0, messages.length - 150)

      // Conta como "não lida" apenas se o chat estiver fechado.
      const unread = state.chatOpen ? 0 : Math.min(99, state.unread + 1)

      return { messages, unread }
    }),

  setConnections: (connections) => set({ connections }),

  setSelfZone: (zone) =>
    set((state) => {
      if (state.selfZone?.id === zone?.id) return {}
      return { selfZone: zone }
    }),

  toggleChat: () =>
    set((state) => ({
      chatOpen: !state.chatOpen,
      unread: state.chatOpen ? state.unread : 0,
    })),

  setChatOpen: (chatOpen) => set({ chatOpen, unread: 0 }),

  // Atualiza também o registro do próprio jogador em `players`, para que a
  // etiqueta de nome 3D reflita imediatamente o estado de mic/câmera.
  setMicOn: (micOn) =>
    set((state) => {
      const self = state.selfId ? state.players[state.selfId] : undefined
      if (!self) return { micOn }
      return {
        micOn,
        players: { ...state.players, [self.id]: { ...self, micOn } },
      }
    }),

  setCamOn: (camOn) =>
    set((state) => {
      const self = state.selfId ? state.players[state.selfId] : undefined
      if (!self) return { camOn }
      return {
        camOn,
        players: { ...state.players, [self.id]: { ...self, camOn } },
      }
    }),

  setScreenOn: (screenOn) =>
    set((state) => {
      const self = state.selfId ? state.players[state.selfId] : undefined
      if (!self) return { screenOn }
      return {
        screenOn,
        players: { ...state.players, [self.id]: { ...self, screenOn } },
      }
    }),
}))
