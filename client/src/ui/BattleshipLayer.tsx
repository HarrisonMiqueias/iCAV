import { useEffect, useMemo, useState } from 'react'
import {
  cellKey,
  cellLabel,
  shipCells,
  useBattleshipStore,
  type Cell,
  type PlacedShip,
  type ShotMark,
  type ShotPayload,
  type StartPayload,
} from '../battleshipStore'
import {
  cancelBattleshipInvite,
  leaveBattleship,
  placeBattleshipFleet,
  respondBattleshipInvite,
  socket,
  fireBattleship,
} from '../socket'
import {
  BattleshipIcon,
  CloseIcon,
  MinusIcon,
  RotateIcon,
  TargetIcon,
} from './Icons'

const abortNotices: Record<string, string> = {
  'player-left': 'A partida foi encerrada porque um jogador saiu.',
  reconnect: 'A partida foi encerrada por causa de uma reconexão.',
}

/** Assina os eventos da Batalha Naval uma única vez (enquanto o jogo está aberto). */
function useBattleshipSocket() {
  useEffect(() => {
    const onInvited = (payload: {
      fromId: string
      name: string
      color?: string
    }) => {
      if (!payload?.fromId) return
      useBattleshipStore.getState().receiveInvite({
        fromId: payload.fromId,
        name: payload.name ?? 'Jogador',
        color: payload.color,
      })
    }

    const onInviteCancelled = (payload: { fromId?: string }) => {
      const store = useBattleshipStore.getState()
      if (store.invite && store.invite.fromId === payload?.fromId) {
        store.dismissInvite()
      }
    }

    const onInviteDeclined = (payload: { byId?: string; name?: string }) => {
      const store = useBattleshipStore.getState()
      store.clearInviteSent()
      store.setNotice(
        payload?.name
          ? `${payload.name} recusou o convite.`
          : 'O convite foi recusado.'
      )
    }

    const onStart = (payload: StartPayload) => {
      if (!payload?.matchId) return
      useBattleshipStore.getState().startMatch(payload)
    }

    const onPlaced = () => {
      useBattleshipStore.getState().markPlaced()
    }

    const onReady = (payload: { turn?: string | null }) => {
      useBattleshipStore.getState().startPlaying(payload?.turn ?? '')
    }

    const onShot = (payload: ShotPayload) => {
      if (!payload?.matchId) return
      useBattleshipStore.getState().applyShot(payload)
    }

    const onAborted = (payload: {
      reason?: string
      winnerId?: string | null
    }) => {
      const store = useBattleshipStore.getState()
      const reason = payload?.reason ?? ''
      store.abortMatch(
        reason,
        payload?.winnerId ?? null
      )
      if (abortNotices[reason] && !payload?.winnerId) {
        store.setNotice(abortNotices[reason])
      }
    }

    socket.on('battleship:invited', onInvited)
    socket.on('battleship:invite-cancelled', onInviteCancelled)
    socket.on('battleship:invite-declined', onInviteDeclined)
    socket.on('battleship:start', onStart)
    socket.on('battleship:placed', onPlaced)
    socket.on('battleship:ready', onReady)
    socket.on('battleship:shot', onShot)
    socket.on('battleship:aborted', onAborted)

    return () => {
      socket.off('battleship:invited', onInvited)
      socket.off('battleship:invite-cancelled', onInviteCancelled)
      socket.off('battleship:invite-declined', onInviteDeclined)
      socket.off('battleship:start', onStart)
      socket.off('battleship:placed', onPlaced)
      socket.off('battleship:ready', onReady)
      socket.off('battleship:shot', onShot)
      socket.off('battleship:aborted', onAborted)
    }
  }, [])
}

interface BoardProps {
  size: number
  /** Navios próprios (tabuleiro "Sua frota"). */
  ships?: PlacedShip[]
  /** Tiros recebidos do oponente (tabuleiro "Sua frota"). */
  incoming?: Record<string, 'hit' | 'miss'>
  /** Tiros dados por mim (tabuleiro do oponente). */
  shots?: Record<string, ShotMark>
  preview?: { cells: Cell[]; valid: boolean } | null
  interactive?: boolean
  onCellClick?: (x: number, y: number) => void
  onCellEnter?: (x: number, y: number) => void
  onCellLeave?: () => void
}

function Board({
  size,
  ships,
  incoming,
  shots,
  preview,
  interactive = false,
  onCellClick,
  onCellEnter,
  onCellLeave,
}: BoardProps) {
  const shipCellsSet = useMemo(() => {
    const set = new Set<string>()
    for (const ship of ships ?? []) {
      for (const cell of ship.cells) set.add(cellKey(cell.x, cell.y))
    }
    return set
  }, [ships])

  const previewState = useMemo(() => {
    const map = new Map<string, boolean>()
    if (preview) {
      for (const cell of preview.cells) {
        map.set(cellKey(cell.x, cell.y), preview.valid)
      }
    }
    return map
  }, [preview])

  const cells: Array<{ x: number; y: number }> = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) cells.push({ x, y })
  }

  return (
    <div
      className="grid w-full max-w-[300px] gap-[2px] rounded-xl bg-sky-900/10 p-1.5 shadow-inner"
      style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}
      onMouseLeave={onCellLeave}
    >
      {cells.map(({ x, y }) => {
        const key = cellKey(x, y)
        const hasShip = shipCellsSet.has(key)
        const incomingMark = incoming?.[key]
        const shotMark = shots?.[key]
        const previewValid = previewState.get(key)

        let tone = 'bg-sky-200'
        if (shots) {
          // Tabuleiro do oponente
          if (shotMark === 'sunk') tone = 'bg-rose-700'
          else if (shotMark === 'hit') tone = 'bg-rose-500'
          else if (shotMark === 'miss') tone = 'bg-sky-100'
          else tone = interactive ? 'bg-sky-200 hover:bg-sky-300' : 'bg-sky-200'
        } else {
          // Minha frota
          if (incomingMark === 'hit') tone = 'bg-rose-500'
          else if (incomingMark === 'miss') tone = 'bg-sky-100'
          else if (hasShip) tone = 'bg-stone-500'
          else tone = 'bg-sky-200'
        }

        const canClick =
          interactive && onCellClick && (!shots || !shotMark)

        return (
          <button
            key={key}
            type="button"
            aria-label={cellLabel(x, y)}
            title={cellLabel(x, y)}
            disabled={!canClick}
            onClick={() => canClick && onCellClick?.(x, y)}
            onMouseEnter={() => onCellEnter?.(x, y)}
            className={`relative aspect-square rounded-[4px] transition-colors ${tone} ${
              canClick ? 'cursor-pointer' : 'cursor-default'
            } ${
              previewValid === true
                ? 'ring-2 ring-inset ring-emerald-500'
                : previewValid === false
                  ? 'ring-2 ring-inset ring-rose-500'
                  : ''
            }`}
          >
            {shotMark === 'miss' || incomingMark === 'miss' ? (
              <span className="absolute inset-0 m-auto h-1.5 w-1.5 rounded-full bg-sky-500" />
            ) : null}
            {shotMark === 'hit' || incomingMark === 'hit' ? (
              <span className="absolute inset-0 m-auto h-2 w-2 rounded-full bg-white/90" />
            ) : null}
            {shotMark === 'sunk' ? (
              <span className="absolute inset-0 grid place-items-center text-sm font-black leading-none text-white">
                ×
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

function FleetPanel() {
  const match = useBattleshipStore((state) => state.match)
  const draft = useBattleshipStore((state) => state.draft)
  const selectedShipId = useBattleshipStore((state) => state.selectedShipId)
  const orientation = useBattleshipStore((state) => state.orientation)
  const selectShip = useBattleshipStore((state) => state.selectShip)
  const removePlaced = useBattleshipStore((state) => state.removePlaced)
  const toggleOrientation = useBattleshipStore((state) => state.toggleOrientation)
  const clearDraft = useBattleshipStore((state) => state.clearDraft)
  const randomizeDraft = useBattleshipStore((state) => state.randomizeDraft)

  if (!match) return null

  const placedIds = new Set(draft.map((ship) => ship.id))
  const allPlaced = draft.length === match.fleet.length

  return (
    <div className="flex w-full max-w-[280px] flex-col gap-2.5">
      <p className="rounded-lg bg-sky-50 px-2.5 py-2 text-[11px] leading-snug text-stone-600">
        Escolha um navio e clique no tabuleiro para posicioná-lo. Use{' '}
        <strong>Girar</strong> para alternar entre horizontal e vertical.
      </p>

      <ul className="space-y-1.5">
        {match.fleet.map((ship) => {
          const placed = placedIds.has(ship.id)
          const selected = selectedShipId === ship.id
          return (
            <li key={ship.id}>
              <button
                type="button"
                onClick={() =>
                  placed ? removePlaced(ship.id) : selectShip(ship.id)
                }
                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                  selected
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                    : placed
                      ? 'border-stone-200 bg-stone-100 text-stone-500'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-sky-300 hover:bg-sky-50'
                }`}
                title={
                  placed
                    ? 'Clique para remover e reposicionar'
                    : 'Clique para selecionar'
                }
              >
                <span className="truncate font-medium">{ship.name}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="flex gap-[2px]">
                    {Array.from({ length: ship.length }, (_, index) => (
                      <span
                        key={index}
                        className={`h-2.5 w-1.5 rounded-[2px] ${
                          placed ? 'bg-stone-400' : 'bg-emerald-500'
                        }`}
                      />
                    ))}
                  </span>
                  <span className="w-12 text-right text-[10px] uppercase tracking-wide text-stone-400">
                    {placed ? 'pronto' : `${ship.length} céls`}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={toggleOrientation}
          className="inline-flex items-center gap-1 rounded-lg bg-stone-100 px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 transition hover:bg-stone-200"
        >
          <RotateIcon className="h-3.5 w-3.5" />
          Girar ({orientation === 'h' ? 'horizontal' : 'vertical'})
        </button>
        <button
          type="button"
          onClick={randomizeDraft}
          className="rounded-lg bg-sky-100 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 transition hover:bg-sky-200"
        >
          Aleatório
        </button>
        <button
          type="button"
          onClick={clearDraft}
          className="rounded-lg bg-stone-100 px-2.5 py-1.5 text-[11px] font-semibold text-stone-600 transition hover:bg-stone-200"
        >
          Limpar
        </button>
      </div>

      <button
        type="button"
        disabled={!allPlaced}
        onClick={() => {
          const state = useBattleshipStore.getState()
          if (!state.match) return
          placeBattleshipFleet(
            state.match.id,
            state.draft.map((ship) => ({ id: ship.id, cells: ship.cells }))
          )
        }}
        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white shadow-sm transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-400"
      >
        <TargetIcon className="h-3.5 w-3.5" />
        Confirmar frota
      </button>
    </div>
  )
}

function PlacingView() {
  const match = useBattleshipStore((state) => state.match)
  const draft = useBattleshipStore((state) => state.draft)
  const selectedShipId = useBattleshipStore((state) => state.selectedShipId)
  const orientation = useBattleshipStore((state) => state.orientation)
  const placeSelected = useBattleshipStore((state) => state.placeSelected)
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)

  if (!match) return null

  const selectedShip = match.fleet.find((ship) => ship.id === selectedShipId)
  const preview =
    hover && selectedShip
      ? (() => {
          const cells = shipCells(
            hover.x,
            hover.y,
            selectedShip.length,
            orientation,
            match.size
          )
          if (!cells) {
            return {
              cells: [] as Cell[],
              valid: false,
            }
          }
          const otherShips = draft.filter((ship) => ship.id !== selectedShip.id)
          const occupied = new Set<string>()
          for (const ship of otherShips) {
            for (const cell of ship.cells) occupied.add(cellKey(cell.x, cell.y))
          }
          const valid = !cells.some((cell) =>
            occupied.has(cellKey(cell.x, cell.y))
          )
          return { cells, valid }
        })()
      : null

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:justify-center">
      <div className="flex w-full flex-col items-center gap-1.5">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-400">
          Sua frota
        </span>
        <Board
          size={match.size}
          ships={draft}
          preview={preview}
          interactive={Boolean(selectedShip)}
          onCellClick={(x, y) => placeSelected(x, y)}
          onCellEnter={(x, y) => setHover({ x, y })}
          onCellLeave={() => setHover(null)}
        />
        <span className="text-[10px] text-stone-400">
          {selectedShip
            ? `Posicionando: ${selectedShip.name} (${selectedShip.length} células, ${
                orientation === 'h' ? 'horizontal' : 'vertical'
              })`
            : draft.length === match.fleet.length
              ? 'Frota completa. Confirme para começar.'
              : 'Selecione um navio ao lado.'}
        </span>
      </div>
      <FleetPanel />
    </div>
  )
}

function WaitingView() {
  const match = useBattleshipStore((state) => state.match)
  if (!match) return null
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
        Frota confirmada. Aguardando {match.opponent.name} posicionar...
      </div>
      <Board size={match.size} ships={match.myShips} />
    </div>
  )
}

function HazardDot({ color }: { color?: string }) {
  return (
    <span
      className="h-2 w-2 shrink-0 rounded-full"
      style={{ backgroundColor: color ?? '#78716c' }}
    />
  )
}

function PlayingView() {
  const match = useBattleshipStore((state) => state.match)
  if (!match) return null

  const isOver = match.phase === 'over'
  const myTurn = match.turn === match.selfId
  const won = isOver && match.winnerId === match.selfId

  return (
    <div className="flex flex-col items-center gap-3">
      {isOver ? (
        <div
          className={`w-full rounded-xl px-4 py-2.5 text-center text-sm font-bold ${
            won
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-rose-100 text-rose-800'
          }`}
        >
          {won
            ? `Vitória! Você afundou toda a frota de ${match.opponent.name}.`
            : `Derrota. ${match.opponent.name} afundou toda a sua frota.`}
        </div>
      ) : (
        <div
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
            myTurn
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-stone-100 text-stone-600'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              myTurn ? 'animate-pulse bg-emerald-500' : 'bg-stone-400'
            }`}
          />
          {myTurn
            ? 'Sua vez! Clique em uma célula da frota do oponente.'
            : `Vez de ${match.opponent.name}...`}
        </div>
      )}

      <div className="flex w-full flex-col items-center gap-4 sm:flex-row sm:items-start sm:justify-center">
        <div className="flex w-full flex-col items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-400">
            Sua frota
          </span>
          <Board
            size={match.size}
            ships={match.myShips}
            incoming={match.incoming}
          />
        </div>

        <div className="flex w-full flex-col items-center gap-1.5">
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-stone-400">
            <HazardDot color={match.opponent.color} />
            Frota de {match.opponent.name}
          </span>
          <Board
            size={match.size}
            shots={match.myShots}
            interactive={!isOver && myTurn}
            onCellClick={(x, y) => {
              if (!isOver && myTurn) fireBattleship(match.id, x, y)
            }}
          />
        </div>
      </div>

      <div className="max-h-24 w-full max-w-[580px] overflow-y-auto rounded-lg bg-stone-50 px-3 py-2 text-[11px] leading-relaxed text-stone-600">
        {match.log.slice(-8).map((entry, index) => (
          <p key={index} className="border-b border-stone-200/60 py-0.5 last:border-0">
            {entry}
          </p>
        ))}
      </div>

      {isOver ? (
        <button
          type="button"
          onClick={() => useBattleshipStore.getState().closeMatch()}
          className="rounded-lg bg-stone-800 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-stone-700"
        >
          Fechar partida
        </button>
      ) : (
        <button
          type="button"
          onClick={() => leaveBattleship()}
          className="rounded-lg bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100"
        >
          Desistir da partida
        </button>
      )}
    </div>
  )
}

function MatchOverlay() {
  const match = useBattleshipStore((state) => state.match)
  if (!match) return null

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-stone-950/45 p-3 backdrop-blur-sm">
      <div className="glass animate-fade-in flex max-h-[95vh] w-full max-w-[700px] flex-col overflow-hidden p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-sky-100 text-sky-700">
              <BattleshipIcon className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold tracking-tight text-stone-800">
                Batalha Naval
              </h2>
              <p className="flex items-center gap-1.5 text-[11px] text-stone-500">
                contra{' '}
                <span className="inline-flex items-center gap-1 font-semibold text-stone-700">
                  <HazardDot color={match.opponent.color} />
                  {match.opponent.name}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => useBattleshipStore.getState().setOpen(false)}
            title="Minimizar (a partida continua)"
            aria-label="Minimizar partida"
            className="grid h-7 w-7 place-items-center rounded-md bg-stone-100 text-stone-600 transition hover:bg-stone-200"
          >
            <MinusIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 overflow-y-auto pr-1">
          {match.phase === 'placing' ? (
            <PlacingView />
          ) : match.phase === 'waiting' ? (
            <WaitingView />
          ) : (
            <PlayingView />
          )}
        </div>
      </div>
    </div>
  )
}

function InviteToast() {
  const invite = useBattleshipStore((state) => state.invite)
  if (!invite) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-3">
      <div className="glass pointer-events-auto animate-fade-in flex w-full max-w-[360px] items-center gap-3 px-3.5 py-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-sky-100 text-sky-700">
          <BattleshipIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
            <HazardDot color={invite.color} />
            <span className="truncate">{invite.name}</span>
          </p>
          <p className="text-[11px] text-stone-500">
            desafiou você para Batalha Naval!
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => respondBattleshipInvite(invite.fromId, false)}
            className="rounded-lg bg-stone-100 px-2.5 py-1.5 text-[11px] font-semibold text-stone-600 transition hover:bg-stone-200"
          >
            Recusar
          </button>
          <button
            type="button"
            onClick={() => respondBattleshipInvite(invite.fromId, true)}
            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-600"
          >
            Jogar
          </button>
        </div>
      </div>
    </div>
  )
}

function SentInviteToast() {
  const inviteSentTo = useBattleshipStore((state) => state.inviteSentTo)
  const match = useBattleshipStore((state) => state.match)
  if (!inviteSentTo || match) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-3">
      <div className="glass pointer-events-auto animate-fade-in flex items-center gap-3 px-3.5 py-2.5">
        <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" />
        <p className="text-xs text-stone-600">
          Convite enviado para{' '}
          <strong className="text-stone-800">{inviteSentTo.name}</strong>...
        </p>
        <button
          type="button"
          onClick={() => cancelBattleshipInvite(inviteSentTo.id)}
          className="rounded-lg bg-stone-100 px-2.5 py-1.5 text-[11px] font-semibold text-stone-600 transition hover:bg-stone-200"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}

function NoticeToast() {
  const notice = useBattleshipStore((state) => state.notice)
  const setNotice = useBattleshipStore((state) => state.setNotice)

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 4500)
    return () => clearTimeout(timer)
  }, [notice, setNotice])

  if (!notice) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-50 flex justify-center px-3">
      <div className="glass pointer-events-auto animate-fade-in flex items-center gap-3 px-3.5 py-2">
        <span className="text-xs text-stone-700">{notice}</span>
        <button
          type="button"
          onClick={() => setNotice(null)}
          aria-label="Fechar aviso"
          className="grid h-5 w-5 place-items-center rounded text-stone-500 transition hover:bg-stone-100"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

/**
 * Camada da Batalha Naval sobre o jogo 3D: convites, painel da partida e
 * botão flutuante para reabrir quando minimizada.
 */
export function BattleshipLayer() {
  useBattleshipSocket()

  const match = useBattleshipStore((state) => state.match)
  const open = useBattleshipStore((state) => state.open)
  const turn = match?.turn ?? null
  const selfId = match?.selfId ?? null

  const myTurn = match?.phase === 'playing' && turn === selfId

  return (
    <>
      <InviteToast />
      <SentInviteToast />
      <NoticeToast />

      {match && open ? <MatchOverlay /> : null}

      {match && !open ? (
        <button
          type="button"
          onClick={() => useBattleshipStore.getState().setOpen(true)}
          className="glass fixed bottom-24 left-4 z-30 inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-sky-800 transition hover:bg-sky-50"
        >
          <BattleshipIcon className="h-4 w-4" />
          Batalha Naval
          {myTurn ? (
            <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
              sua vez
            </span>
          ) : null}
        </button>
      ) : null}
    </>
  )
}
