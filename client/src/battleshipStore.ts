import { create } from 'zustand'

/**
 * ============================================================================
 *  Batalha Naval — estado do cliente
 * ============================================================================
 *  Guarda apenas o que a interface precisa: convites, fase da partida, frota
 *  posicionada, tiros e o histórico curto. A frota do oponente nunca chega ao
 *  cliente: o servidor resolve cada tiro e devolve só o resultado.
 * ============================================================================
 */

export interface ShipDefinition {
  id: string
  name: string
  length: number
}

export interface Cell {
  x: number
  y: number
}

export interface PlacedShip extends ShipDefinition {
  cells: Cell[]
}

export type ShotMark = 'miss' | 'hit' | 'sunk'
export type Orientation = 'h' | 'v'
export type MatchPhase = 'placing' | 'waiting' | 'playing' | 'over'

export interface OpponentInfo {
  id: string
  name: string
  color?: string
}

export interface InviteInfo {
  fromId: string
  name: string
  color?: string
}

export interface BattleshipMatch {
  id: string
  selfId: string
  opponent: OpponentInfo
  size: number
  fleet: ShipDefinition[]
  phase: MatchPhase
  myShips: PlacedShip[]
  /** Tiros que eu dei no tabuleiro do oponente. */
  myShots: Record<string, ShotMark>
  /** Tiros que o oponente deu no meu tabuleiro. */
  incoming: Record<string, 'hit' | 'miss'>
  turn: string | null
  winnerId: string | null
  log: string[]
}

export interface StartPayload {
  matchId: string
  selfId: string
  opponent: OpponentInfo
  size: number
  ships: ShipDefinition[]
}

export interface ShotPayload {
  matchId: string
  by: string
  x: number
  y: number
  result: ShotMark
  sunkShip: { id: string; name: string; cells: Cell[] } | null
  turn: string | null
  winnerId: string | null
}

interface BattleshipStore {
  invite: InviteInfo | null
  /** Convite enviado e ainda sem resposta. */
  inviteSentTo: OpponentInfo | null
  match: BattleshipMatch | null
  /** Painel aberto (a partida continua se for minimizado). */
  open: boolean
  notice: string | null
  /** Rascunho de posicionamento antes de confirmar a frota. */
  draft: PlacedShip[]
  selectedShipId: string | null
  orientation: Orientation

  receiveInvite: (invite: InviteInfo) => void
  dismissInvite: () => void
  setInviteSent: (player: OpponentInfo) => void
  clearInviteSent: () => void
  setNotice: (notice: string | null) => void
  startMatch: (payload: StartPayload) => void
  markPlaced: () => void
  startPlaying: (turn: string) => void
  applyShot: (payload: ShotPayload) => void
  abortMatch: (reason: string, winnerId: string | null) => void
  closeMatch: () => void
  setOpen: (open: boolean) => void

  selectShip: (id: string | null) => void
  toggleOrientation: () => void
  placeSelected: (x: number, y: number) => void
  removePlaced: (id: string) => void
  clearDraft: () => void
  randomizeDraft: () => void
}

export function cellKey(x: number, y: number) {
  return `${x},${y}`
}

/** Coluna em letra + linha em número (ex.: C4). */
export function cellLabel(x: number, y: number) {
  const column = String.fromCharCode(65 + x)
  return `${column}${y + 1}`
}

/** Células de um navio a partir da primeira posição e da orientação. */
export function shipCells(
  x: number,
  y: number,
  length: number,
  orientation: Orientation,
  size: number
): Cell[] | null {
  const cells: Cell[] = []
  for (let i = 0; i < length; i++) {
    const cx = orientation === 'h' ? x + i : x
    const cy = orientation === 'h' ? y : y + i
    if (cx < 0 || cy < 0 || cx >= size || cy >= size) return null
    cells.push({ x: cx, y: cy })
  }
  return cells
}

function occupiedSet(ships: PlacedShip[]) {
  const set = new Set<string>()
  for (const ship of ships) {
    for (const cell of ship.cells) set.add(cellKey(cell.x, cell.y))
  }
  return set
}

/** Sorteia uma frota completa válida (usada no botão "Aleatório"). */
function randomFleet(
  fleet: ShipDefinition[],
  size: number
): PlacedShip[] {
  const placed: PlacedShip[] = []
  for (const ship of fleet) {
    let cells: Cell[] | null = null
    for (let attempt = 0; attempt < 500 && !cells; attempt++) {
      const orientation: Orientation = Math.random() < 0.5 ? 'h' : 'v'
      const x = Math.floor(Math.random() * size)
      const y = Math.floor(Math.random() * size)
      const candidate = shipCells(x, y, ship.length, orientation, size)
      if (!candidate) continue
      const occupied = occupiedSet(placed)
      if (candidate.some((cell) => occupied.has(cellKey(cell.x, cell.y)))) {
        continue
      }
      cells = candidate
    }
    if (!cells) continue
    placed.push({ ...ship, cells })
  }
  return placed
}

const ABORT_MESSAGES: Record<string, string> = {
  'player-left': 'A partida foi encerrada porque um jogador saiu.',
  reconnect: 'A partida foi encerrada por causa de uma reconexão.',
}

export const useBattleshipStore = create<BattleshipStore>((set, get) => ({
  invite: null,
  inviteSentTo: null,
  match: null,
  open: true,
  notice: null,
  draft: [],
  selectedShipId: null,
  orientation: 'h',

  receiveInvite: (invite) =>
    set((state) => {
      // Já estou em partida: ignora o convite.
      if (state.match) return {}
      return { invite, notice: null }
    }),

  dismissInvite: () => set({ invite: null }),

  setInviteSent: (inviteSentTo) => set({ inviteSentTo, notice: null }),

  clearInviteSent: () => set({ inviteSentTo: null }),

  setNotice: (notice) => set({ notice }),

  startMatch: (payload) =>
    set({
      invite: null,
      inviteSentTo: null,
      notice: null,
      open: true,
      draft: [],
      selectedShipId: payload.ships[0]?.id ?? null,
      orientation: 'h',
      match: {
        id: payload.matchId,
        selfId: payload.selfId,
        opponent: payload.opponent,
        size: payload.size,
        fleet: payload.ships,
        phase: 'placing',
        myShips: [],
        myShots: {},
        incoming: {},
        turn: null,
        winnerId: null,
        log: [
          `Partida contra ${payload.opponent.name}. Posicione sua frota!`,
        ],
      },
    }),

  markPlaced: () =>
    set((state) => {
      if (!state.match || state.match.phase !== 'placing') return {}
      return {
        match: {
          ...state.match,
          phase: 'waiting',
          myShips: state.draft,
          log: [...state.match.log, 'Frota confirmada. Aguardando o oponente...'],
        },
      }
    }),

  startPlaying: (turn) =>
    set((state) => {
      if (!state.match) return {}
      return {
        match: {
          ...state.match,
          phase: 'playing',
          turn,
          log: [
            ...state.match.log,
            turn === state.match.selfId
              ? 'Todos posicionaram. Você começa!'
              : 'Todos posicionaram. O oponente começa.',
          ],
        },
      }
    }),

  applyShot: (payload) =>
    set((state) => {
      const match = state.match
      if (!match || match.id !== payload.matchId) return {}

      const key = cellKey(payload.x, payload.y)
      const label = cellLabel(payload.x, payload.y)
      const myShots = { ...match.myShots }
      const incoming = { ...match.incoming }
      const log = [...match.log]

      if (payload.by === match.selfId) {
        myShots[key] = payload.result
        if (payload.result === 'sunk' && payload.sunkShip) {
          for (const cell of payload.sunkShip.cells) {
            myShots[cellKey(cell.x, cell.y)] = 'sunk'
          }
          log.push(`Você afundou o ${payload.sunkShip.name}!`)
        } else if (payload.result === 'hit') {
          log.push(`Acerto em ${label}.`)
        } else {
          log.push(`Água em ${label}.`)
        }
      } else {
        incoming[key] = payload.result === 'miss' ? 'miss' : 'hit'
        if (payload.result === 'sunk' && payload.sunkShip) {
          log.push(`Seu ${payload.sunkShip.name} foi afundado.`)
        } else if (payload.result === 'hit') {
          log.push(`O oponente acertou um navio seu em ${label}.`)
        } else {
          log.push(`O oponente atirou na água em ${label}.`)
        }
      }

      if (payload.winnerId) {
        log.push(
          payload.winnerId === match.selfId
            ? 'Você venceu a partida!'
            : `${match.opponent.name} venceu a partida.`
        )
      }

      return {
        match: {
          ...match,
          myShots,
          incoming,
          turn: payload.turn,
          winnerId: payload.winnerId,
          phase: payload.winnerId ? 'over' : 'playing',
          log: log.slice(-40),
        },
      }
    }),

  abortMatch: (reason, winnerId) =>
    set((state) => {
      if (!state.match) return {}
      const base =
        ABORT_MESSAGES[reason] ??
        (reason === 'player-left'
          ? 'A partida foi encerrada.'
          : 'A partida foi encerrada.')
      const message =
        winnerId && winnerId === state.match.selfId
          ? 'Você venceu: o oponente saiu da partida.'
          : base
      return {
        match: null,
        draft: [],
        selectedShipId: null,
        open: false,
        notice: message,
      }
    }),

  closeMatch: () =>
    set({
      match: null,
      draft: [],
      selectedShipId: null,
      open: false,
      invite: null,
      inviteSentTo: null,
    }),

  setOpen: (open) => set({ open }),

  selectShip: (selectedShipId) => set({ selectedShipId }),

  toggleOrientation: () =>
    set((state) => ({
      orientation: state.orientation === 'h' ? 'v' : 'h',
    })),

  placeSelected: (x, y) => {
    const state = get()
    const match = state.match
    if (!match || match.phase !== 'placing') return

    const ship = match.fleet.find((item) => item.id === state.selectedShipId)
    if (!ship) return

    const cells = shipCells(x, y, ship.length, state.orientation, match.size)
    if (!cells) return

    const remaining = state.draft.filter((item) => item.id !== ship.id)
    const occupied = occupiedSet(remaining)
    if (cells.some((cell) => occupied.has(cellKey(cell.x, cell.y)))) return

    const draft = [...remaining, { ...ship, cells }]
    const placedIds = new Set(draft.map((item) => item.id))
    const nextShip = match.fleet.find((item) => !placedIds.has(item.id))

    set({ draft, selectedShipId: nextShip?.id ?? null })
  },

  removePlaced: (id) =>
    set((state) => ({
      draft: state.draft.filter((ship) => ship.id !== id),
      // Devolve o navio clicado para a seleção, facilitando reposicionar.
      selectedShipId: id,
    })),

  clearDraft: () =>
    set((state) => ({
      draft: [],
      selectedShipId: state.match?.fleet[0]?.id ?? null,
    })),

  randomizeDraft: () => {
    const match = get().match
    if (!match) return
    const draft = randomFleet(match.fleet, match.size)
    const placedIds = new Set(draft.map((ship) => ship.id))
    const nextShip = match.fleet.find((ship) => !placedIds.has(ship.id))
    set({ draft, selectedShipId: nextShip?.id ?? null })
  },
}))
