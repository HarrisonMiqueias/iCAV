import { create } from 'zustand'
import type {
  ChatMessage,
  Connection,
  Gender,
  PlayerState,
  Poop,
  Zone,
} from './types'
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

const GENDER_KEY = 'echocav:gender'

/**
 * Salas fixas disponíveis (mesma lista do servidor). Não há criação de salas:
 * o usuário só escolhe uma destas opções na tela de login.
 */
export const ROOMS = [
  { id: 'itarget', label: 'Itarget', requiresPassword: true },
  { id: 'convidados', label: 'Convidados', requiresPassword: false },
] as const

export type RoomId = (typeof ROOMS)[number]['id']

/** Sala usada quando nada é informado (mesmo padrão do servidor). */
export const DEFAULT_ROOM: RoomId = 'convidados'

/** Rótulo de exibição da sala (usado no HUD e no seletor). */
export function roomLabel(room: string): string {
  return ROOMS.find((item) => item.id === room)?.label ?? room
}

/** Indica se a sala exige senha. */
export function roomRequiresPassword(room: string): boolean {
  return ROOMS.find((item) => item.id === room)?.requiresPassword ?? false
}

/**
 * Lê a sala inicial da URL (`?sala=itarget` ou `?sala=convidados`) para
 * permitir links diretos. Valores desconhecidos caem na sala padrão.
 */
function readInitialRoom(): RoomId {
  if (typeof window === 'undefined') return DEFAULT_ROOM
  try {
    const raw = new URLSearchParams(window.location.search).get('sala')
    const cleaned = String(raw ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()

    if (cleaned === 'itarget') return 'itarget'
    if (cleaned === 'convidados' || cleaned === 'convidado') {
      return 'convidados'
    }
    return DEFAULT_ROOM
  } catch {
    return DEFAULT_ROOM
  }
}

/** Lê o gênero salvo da última visita (padrão: masculino). */
function readStoredGender(): Gender {
  if (typeof localStorage === 'undefined') return 'male'
  try {
    return localStorage.getItem(GENDER_KEY) === 'female' ? 'female' : 'male'
  } catch {
    // Storage bloqueado (modo privado/configurações): usa o padrão.
    return 'male'
  }
}

interface GameStore {
  status: GameStatus
  /** ID de socket do jogador local (definido pelo servidor). */
  selfId: string | null
  /** Nome digitado na tela inicial. */
  selfName: string
  /** Sala escolhida na tela inicial (isola jogadores, chat e mídia). */
  selfRoom: RoomId
  /** Senha da sala atual (somente em memória, para reconexão). */
  selfRoomPassword: string
  /** Aparência escolhida na tela inicial (masculino/feminino). */
  selfGender: Gender
  /** Todos os jogadores, indexados por id. Inclui o próprio jogador. */
  players: Record<string, PlayerState>
  /** Bolos ativos no chão (somem após 20 segundos). */
  poops: Poop[]
  messages: ChatMessage[]
  connections: Connection[]
  /** Zona privada onde o jogador local está agora (ou null). */
  selfZone: Zone | null
  /** Assento livre mais próximo do jogador local (para o aviso da tecla F). */
  nearSeatId: string | null
  chatOpen: boolean
  /** Mensagens novas recebidas com o chat fechado (badge no botão). */
  unread: number
  micOn: boolean
  camOn: boolean
  /** true enquanto o jogador local compartilha a tela. */
  screenOn: boolean
  /** Mensagem de erro exibida na tela inicial. */
  error: string | null
  /** Aviso de chamada recebida (só o jogador chamado vê). */
  callNotice: { id: number; name: string; color?: string } | null

  // ---- ações -------------------------------------------------------------
  setStatus: (status: GameStatus) => void
  setSelfName: (name: string) => void
  setSelfRoom: (room: RoomId) => void
  setSelfRoomPassword: (password: string) => void
  setSelfGender: (gender: Gender) => void
  setError: (error: string | null) => void
  enterRoom: (
    self: PlayerState,
    players: PlayerState[],
    room?: string
  ) => void
  applyMove: (id: string, x: number, z: number, rotation: number) => void
  /** Atualiza posição/rotação e o assento ocupado (null = de pé). */
  applySeat: (
    id: string,
    seatId: string | null,
    x: number,
    z: number,
    rotation: number
  ) => void
  setNearSeat: (seatId: string | null) => void
  setPlayerWaving: (id: string, waving: boolean) => void
  setPlayerPunching: (id: string, punching: boolean) => void
  setPlayerPooping: (id: string, pooping: boolean) => void
  setPlayerKnocked: (id: string, knocked: boolean) => void
  addPoop: (poop: {
    id: string
    x: number
    z: number
    durationMs: number
    by?: string
  }) => void
  syncPoops: (
    poops: Array<{
      id: string
      x: number
      z: number
      remainingMs: number
      by?: string
    }>
  ) => void
  removePoop: (id: string) => void
  prunePoops: (now: number) => void
  setCallNotice: (
    notice: { id: number; name: string; color?: string } | null
  ) => void
  applyMedia: (
    id: string,
    micOn: boolean,
    camOn: boolean,
    screenOn: boolean
  ) => void
  addPlayer: (player: PlayerState) => void
  /** Troca o id de um jogador que reconectou, sem tratar como saída/entrada. */
  replacePlayer: (previousId: string, player: PlayerState) => void
  removePlayer: (id: string) => void
  addMessage: (message: ChatMessage) => void
  setConnections: (connections: Connection[]) => void
  setSelfZone: (zone: Zone | null) => void
  toggleChat: () => void
  setChatOpen: (open: boolean) => void
  setMicOn: (on: boolean) => void
  setCamOn: (on: boolean) => void
  setScreenOn: (on: boolean) => void
  /** Sai da sala e volta para a tela inicial (mantém nome e gênero). */
  leaveRoom: () => void
}

function toRecord(players: PlayerState[]): Record<string, PlayerState> {
  return Object.fromEntries(players.map((player) => [player.id, player]))
}

export const useGameStore = create<GameStore>((set) => ({
  status: 'idle',
  selfId: null,
  selfName: '',
  selfRoom: readInitialRoom(),
  selfRoomPassword: '',
  selfGender: readStoredGender(),
  players: {},
  poops: [],
  messages: [],
  connections: [],
  selfZone: null,
  nearSeatId: null,
  chatOpen: false,
  unread: 0,
  micOn: true,
  camOn: true,
  screenOn: false,
  error: null,
  callNotice: null,

  setStatus: (status) => set({ status }),
  setSelfName: (selfName) => set({ selfName }),
  setSelfRoom: (selfRoom) => set({ selfRoom }),
  setSelfRoomPassword: (selfRoomPassword) => set({ selfRoomPassword }),
  setSelfGender: (selfGender) => {
    // Guarda a preferência para a próxima visita (nome não é persistido).
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(GENDER_KEY, selfGender)
      } catch {
        /* modo privado: a preferência vale só para esta sessão */
      }
    }
    set({ selfGender })
  },
  setError: (error) => set({ error }),

  /**
   * Chamado quando o servidor responde com o evento `init`.
   * Também reposiciona o jogador local (spawn/teleporte).
   */
  enterRoom: (self, players, room) =>
    set((state) => {
      // Preserva o nome que o usuário digitou (o servidor pode ter sanitizado).
      // O gênero também cai para a escolha local se o servidor for antigo.
      const gender: Gender =
        self.gender === 'female' || self.gender === 'male'
          ? self.gender
          : state.selfGender

      const normalizedSelf: PlayerState = {
        ...self,
        name: self.name || state.selfName,
        gender,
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
        selfRoom:
          room === 'itarget' || room === 'convidados'
            ? room
            : state.selfRoom,
        selfGender: gender,
        players: toRecord(players.map((p) => (p.id === self.id ? normalizedSelf : p))),
        // Entrada nova (não reconexão): limpa o histórico da sessão anterior,
        // inclusive a mensagem de sistema "fulano saiu" gerada ao clicar em Sair.
        messages: state.status === 'online' ? state.messages : [],
        unread: state.status === 'online' ? state.unread : 0,
        micOn: normalizedSelf.micOn,
        camOn: normalizedSelf.camOn,
        screenOn: normalizedSelf.screenOn ?? false,
        error: null,
        // Limpa conexões antigas (reconexão); o hook de proximidade
        // recalcula tudo no próximo tick.
        connections: [],
        selfZone: null,
        nearSeatId: null,
        callNotice: null,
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

  applySeat: (id, seatId, x, z, rotation) =>
    set((state) => {
      const player = state.players[id]
      if (!player) return {}
      if (
        (player.seatId ?? null) === seatId &&
        player.x === x &&
        player.z === z &&
        player.rotation === rotation
      ) {
        return {}
      }

      return {
        players: {
          ...state.players,
          [id]: { ...player, seatId, x, z, rotation },
        },
      }
    }),

  setNearSeat: (nearSeatId) =>
    set((state) => {
      if (state.nearSeatId === nearSeatId) return {}
      return { nearSeatId }
    }),

  setPlayerWaving: (id, waving) =>
    set((state) => {
      const player = state.players[id]
      if (!player) return {}
      if (Boolean(player.waving) === waving) return {}
      return {
        players: {
          ...state.players,
          [id]: { ...player, waving },
        },
      }
    }),

  setPlayerPunching: (id, punching) =>
    set((state) => {
      const player = state.players[id]
      if (!player) return {}
      if (Boolean(player.punching) === punching) return {}
      return {
        players: {
          ...state.players,
          [id]: { ...player, punching },
        },
      }
    }),

  setPlayerPooping: (id, pooping) =>
    set((state) => {
      const player = state.players[id]
      if (!player) return {}
      if (Boolean(player.pooping) === pooping) return {}
      return {
        players: {
          ...state.players,
          [id]: { ...player, pooping },
        },
      }
    }),

  addPoop: ({ id, x, z, durationMs, by }) =>
    set((state) => {
      if (!id || state.poops.some((poop) => poop.id === id)) return {}
      return {
        poops: [
          ...state.poops,
          {
            id,
            x,
            z,
            expiresAt: Date.now() + Math.max(0, Number(durationMs) || 0),
            by,
          },
        ],
      }
    }),

  syncPoops: (list) =>
    set(() => {
      const now = Date.now()
      return {
        poops: (list ?? []).map((poop) => ({
          id: poop.id,
          x: poop.x,
          z: poop.z,
          by: poop.by,
          expiresAt: now + Math.max(0, Number(poop.remainingMs) || 0),
        })),
      }
    }),

  removePoop: (id) =>
    set((state) => {
      if (!state.poops.some((poop) => poop.id === id)) return {}
      return { poops: state.poops.filter((poop) => poop.id !== id) }
    }),

  prunePoops: (now) =>
    set((state) => {
      const poops = state.poops.filter((poop) => poop.expiresAt > now)
      return poops.length === state.poops.length ? {} : { poops }
    }),

  setPlayerKnocked: (id, knocked) =>
    set((state) => {
      const player = state.players[id]
      if (!player) return {}
      if (Boolean(player.knocked) === knocked) return {}
      return {
        players: {
          ...state.players,
          [id]: { ...player, knocked },
        },
      }
    }),

  setCallNotice: (callNotice) => set({ callNotice }),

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

  replacePlayer: (previousId, player) =>
    set((state) => {
      const players = { ...state.players }
      delete players[previousId]
      players[player.id] = player

      return {
        players,
        // A conexão de proximidade antiga fica inválida; o hook recalcula.
        connections: state.connections.filter((c) => c.id !== previousId),
      }
    }),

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

  /**
   * Volta para a tela de login. A saída do canvas desmonta o `GameView`, e o
   * `useWebRTC` fecha as conexões e para as faixas locais no cleanup.
   * Nome, gênero e preferências de mic/câmera são mantidos para a próxima
   * entrada; o estado da sala (jogadores, chat, conexões) é limpo.
   */
  leaveRoom: () =>
    set({
      status: 'idle',
      selfId: null,
      selfRoomPassword: '',
      players: {},
      poops: [],
      messages: [],
      connections: [],
      selfZone: null,
      nearSeatId: null,
      chatOpen: false,
      unread: 0,
      screenOn: false,
      error: null,
      callNotice: null,
    }),
}))
