/**
 * ============================================================================
 *  iCAV - Servidor de presença/multiplayer
 * ============================================================================
 *  Responsabilidades deste arquivo:
 *   1. Subir um servidor HTTP (Express) apenas para health-check/boas-vindas.
 *   2. Anexar o Socket.io ao mesmo servidor HTTP (mesma porta).
 *   3. Manter em memória a lista de jogadores conectados (posição, rotação,
 *      nome, cor, estado de mic/câmera).
 *   4. Repassar eventos de movimento, mídia e chat para todos os clientes.
 *
 *  Observação importante para o MVP:
 *   - O estado fica em memória (Map). Se o processo cair, todos os jogadores
 *     são desconectados e o estado é perdido. Para produção, trocar por
 *     Redis/banco e adicionar autenticação.
 *   - A "lógica de proximidade" (quem está perto de quem) é calculada no
 *     CLIENTE, porque é lá que a posição suavizada/interpolada é conhecida.
 *     O servidor é a fonte da verdade apenas das posições enviadas.
 * ============================================================================
 */

import http from 'node:http'
import { randomUUID } from 'node:crypto'
import express from 'express'
import cors from 'cors'
import { Server } from 'socket.io'

// ---------------------------------------------------------------------------
// Configurações gerais
// ---------------------------------------------------------------------------
const PORT = Number(process.env.PORT ?? 3001)

/** Metade do lado do piso (o piso tem 40x40, então vai de -20 a +20). */
const FLOOR_HALF = 20

/** Nome máximo aceito (mesma regra do client). */
const MAX_NAME_LENGTH = 18

/**
 * Salas fixas do app. Não há criação de salas: o cliente escolhe uma destas
 * e o servidor valida o identificador e a senha (quando houver).
 */
const ROOMS = {
  itarget: { name: 'Itarget', password: '1t4rg3t' },
  convidados: { name: 'Convidados', password: null },
}

const DEFAULT_ROOM = 'convidados'

/** Intervalo mínimo entre mensagens de chat de um mesmo jogador (anti-spam). */
const CHAT_COOLDOWN_MS = 350

/** Intervalo mínimo entre acenos/chamadas de um mesmo jogador (anti-spam). */
const WAVE_COOLDOWN_MS = 1500

/** Tempo em que o alvo fica caído após levar uma pancada (ms). */
const KNOCK_DURATION_MS = 5000

/** Intervalo mínimo entre golpes de um mesmo jogador (anti-spam). */
const HIT_COOLDOWN_MS = 800

/** Distância máxima para acertar outro jogador (com folga para latência). */
const HIT_RANGE = 2.6

/** Tempo que o bolo deixado no chão permanece antes de sumir (ms). */
const POOP_DURATION_MS = 20_000

/** Intervalo mínimo entre usos da tecla Y (anti-spam). */
const POOP_COOLDOWN_MS = 1200

/** Configuração do Batalha Naval. */
const BATTLESHIP_SIZE = 8
const BATTLESHIP_SHIPS = [
  { id: 'carrier', name: 'Porta-aviões', length: 5 },
  { id: 'battleship', name: 'Encouraçado', length: 4 },
  { id: 'cruiser', name: 'Cruzador', length: 3 },
  { id: 'submarine', name: 'Submarino', length: 3 },
  { id: 'destroyer', name: 'Destroyer', length: 2 },
]

/**
 * Deslocamento do bolo em relação ao jogador. Como a câmera é isométrica fixa
 * em (+X, +Z), deixamos o bolo um pouco para o lado da câmera para ele aparecer
 * na frente do avatar em vez de ficar escondido atrás do corpo.
 */
const POOP_OFFSET = 0.55

/**
 * Carência entre a queda do socket e o anúncio de saída no chat. Se a página
 * reconectar nesse intervalo, o assento é retomado sem mensagens (evita que
 * uma rede instável encha o chat de "entrou/saiu").
 */
const DISCONNECT_GRACE_MS = 10_000

/** Paleta usada para diferenciar os avatares (tons quentes e suaves). */
const PLAYER_COLORS = [
  '#e0785f', // terracota
  '#5b8fc9', // azul
  '#8c6cc9', // violeta
  '#d9a441', // mostarda
  '#4f9d8b', // verde-água
  '#c76b98', // rosa
  '#6aa84f', // verde
  '#e08a3c', // laranja
  '#7a9e5a', // oliva
  '#b06a4a', // marrom
]

/**
 * Pontos de spawn em anel ao redor do centro do escritório.
 * O centro fica livre de paredes, então esses pontos são sempre válidos.
 */
const SPAWN_POINTS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i / 8) * Math.PI * 2
  return { x: Math.cos(angle) * 4, z: Math.sin(angle) * 4 }
})

// ---------------------------------------------------------------------------
// Estado em memória
// ---------------------------------------------------------------------------
/**
 * @typedef {Object} Player
 * @property {string} id
 * @property {string} name
 * @property {string} color
 * @property {'male'|'female'} gender
 * @property {string} clientId
 * @property {string} room
 * @property {number} x
 * @property {number} z
 * @property {number} rotation
 * @property {boolean} micOn
 * @property {boolean} camOn
 * @property {boolean} screenOn
 * @property {string|null} seatId
 * @property {number} knockedUntil
 * @property {number} joinedAt
 */

/** @type {Map<string, Player>} */
const players = new Map()

/** Saídas agendadas: id do socket antigo -> timer da carência. */
const pendingLeaves = new Map()

/** Bolos ativos no chão: id -> { id, x, z, by, expiresAt }. */
const poops = new Map()

/** Timers de remoção dos bolos: id -> timer. */
const poopTimers = new Map()

/** Convites pendentes: id do desafiado -> { fromId, room, createdAt }. */
const battleshipInvites = new Map()

/** Partidas ativas: matchId -> partida. */
const battleshipMatches = new Map()

/** Atalho jogador -> matchId (impede duas partidas ao mesmo tempo). */
const battleshipMatchByPlayer = new Map()

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Garante que a posição enviada pelo cliente é um número válido e finito. */
function safeNumber(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/** Normaliza o nome: remove caracteres de controle, espaços extras e limita. */
function sanitizeName(rawName) {
  const cleaned = String(rawName ?? '')
    // remove caracteres de controle (inclui quebras de linha)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH)

  return cleaned || 'Visitante'
}

/**
 * Versão pública do jogador (sem o `clientId`, que é um detalhe interno de
 * reconexão). É o que trafega pelo Socket.io e o que o client guarda.
 */
function publicPlayer(player) {
  const knockedMs = Math.max(0, (player.knockedUntil ?? 0) - Date.now())
  return {
    id: player.id,
    name: player.name,
    color: player.color,
    gender: player.gender,
    x: player.x,
    z: player.z,
    rotation: player.rotation,
    micOn: player.micOn,
    camOn: player.camOn,
    screenOn: player.screenOn,
    seatId: player.seatId ?? null,
    knocked: knockedMs > 0,
    knockedMs,
  }
}

/**
 * Resolve o identificador da sala escolhida. Aceita o id (`itarget`,
 * `convidados`) ou o nome de exibição normalizado (`Itarget`, `Convidados`).
 * Retorna null para qualquer sala que não exista (não há criação de salas).
 */
function resolveRoom(rawRoom) {
  const cleaned = String(rawRoom ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

  if (!cleaned) return DEFAULT_ROOM
  if (cleaned === 'itarget') return 'itarget'
  if (cleaned === 'convidados' || cleaned === 'convidado') return 'convidados'
  return null
}

/** Confere se a senha enviada permite entrar na sala (salas abertas sempre passam). */
function roomPasswordOk(roomId, password) {
  const room = ROOMS[roomId]
  if (!room?.password) return true
  return String(password ?? '') === room.password
}

/** Nome da room do Socket.io para isolar eventos de uma sala. */
function roomChannel(room) {
  return `sala:${room}`
}

/** Envia um evento apenas para os jogadores da sala informada. */
function emitRoom(room, event, payload) {
  io.to(roomChannel(room)).emit(event, payload)
}

/** Id efêmero da página, usado para retomar o assento após uma reconexão. */
function sanitizeClientId(raw) {
  if (typeof raw !== 'string') return ''
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
}

/** Lista de bolos ativos da sala com o tempo restante (init/reconexão). */
function publicPoops(room) {
  const now = Date.now()
  return [...poops.values()]
    .filter((poop) => poop.room === room && poop.expiresAt > now)
    .map((poop) => ({
      id: poop.id,
      x: poop.x,
      z: poop.z,
      by: poop.by,
      remainingMs: poop.expiresAt - now,
    }))
}

/** Remove um bolo do chão e avisa os clientes da mesma sala. */
function removePoopNow(id) {
  const poop = poops.get(id)
  if (!poop) return
  poops.delete(id)
  const timer = poopTimers.get(id)
  if (timer) {
    clearTimeout(timer)
    poopTimers.delete(id)
  }
  emitRoom(poop.room, 'poop:removed', { id })
}

/** Id do assento (cadeira/sofá/banqueta) ou string vazia para "de pé". */
function sanitizeSeatId(raw) {
  if (typeof raw !== 'string') return ''
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
}

/**
 * Procura o assento anterior desta mesma página.
 *
 * - Com `clientId`: é o mesmo socket que caiu e voltou (o id vive na memória
 *   da página), então retomamos o assento sem anúncio no chat.
 * - Sem `clientId` (cliente antigo em cache): só retomamos quando existe
 *   exatamente um jogador desconectado com o mesmo nome na carência.
 */
function findResumablePlayer(clientId, name, room) {
  if (clientId) {
    for (const player of players.values()) {
      if (player.clientId === clientId && player.room === room) return player
    }
    return null
  }

  const candidates = [...players.values()].filter(
    (player) =>
      player.room === room &&
      player.name === name &&
      pendingLeaves.has(player.id)
  )
  return candidates.length === 1 ? candidates[0] : null
}

/** Jogadores de uma sala específica. */
function playersInRoom(room) {
  return [...players.values()].filter((player) => player.room === room)
}

/** Escolhe a primeira cor ainda não usada na sala; se todas estiverem em uso, sorteia. */
function pickColor(room) {
  const used = new Set(playersInRoom(room).map((p) => p.color))
  const free = PLAYER_COLORS.find((color) => !used.has(color))
  if (free) return free
  return PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)]
}

/**
 * Escolhe o ponto de spawn mais distante dos jogadores já presentes na sala.
 * Assim evitamos que todo mundo nasça praticamente no mesmo lugar.
 */
function pickSpawn(room) {
  const alive = playersInRoom(room)
  let best = SPAWN_POINTS[0]
  let bestScore = -Infinity

  for (const point of SPAWN_POINTS) {
    const nearest = alive.length
      ? Math.min(...alive.map((p) => Math.hypot(p.x - point.x, p.z - point.z)))
      : Number.POSITIVE_INFINITY

    if (nearest > bestScore) {
      bestScore = nearest
      best = point
    }
  }

  // Pequeno jitter para não ficar "robótico" quando dois jogadores nascem juntos.
  return {
    x: clamp(best.x + (Math.random() - 0.5) * 0.3, -FLOOR_HALF, FLOOR_HALF),
    z: clamp(best.z + (Math.random() - 0.5) * 0.3, -FLOOR_HALF, FLOOR_HALF),
  }
}

/** Mensagem de sistema exibida no chat (entrou/saiu). */
function systemMessage(text) {
  return {
    id: randomUUID(),
    system: true,
    name: 'Sistema',
    text,
    ts: Date.now(),
  }
}

// ---------------------------------------------------------------------------
// Batalha Naval
// ---------------------------------------------------------------------------

function battleshipKey(x, y) {
  return `${x},${y}`
}

function emitToPlayer(playerId, event, payload) {
  io.to(playerId).emit(event, payload)
}

function battleshipOtherId(match, playerId) {
  return Object.keys(match.players).find((id) => id !== playerId) ?? null
}

function battleshipPlayerInfo(player) {
  return { id: player.id, name: player.name, color: player.color }
}

/** Remove uma partida dos mapas, sem notificar ninguém. */
function dropBattleshipMatch(matchId) {
  const match = battleshipMatches.get(matchId)
  if (!match) return
  battleshipMatches.delete(matchId)
  for (const playerId of Object.keys(match.players)) {
    battleshipMatchByPlayer.delete(playerId)
  }
}

/** Encerra uma partida em andamento e avisa os dois jogadores. */
function abortBattleshipMatch(matchId, reason, winnerId = null) {
  const match = battleshipMatches.get(matchId)
  if (!match) return
  for (const playerId of Object.keys(match.players)) {
    emitToPlayer(playerId, 'battleship:aborted', {
      matchId,
      reason,
      winnerId,
    })
  }
  dropBattleshipMatch(matchId)
}

/** Remove convites enviados/recebidos por um jogador. */
function clearBattleshipInvites(playerId) {
  for (const [targetId, invite] of battleshipInvites.entries()) {
    if (targetId !== playerId && invite.fromId !== playerId) continue
    battleshipInvites.delete(targetId)
    if (targetId !== playerId) {
      emitToPlayer(targetId, 'battleship:invite-cancelled', {
        fromId: invite.fromId,
      })
    }
  }
}

/** Aborta a partida do jogador (saída explícita ou carência vencida). */
function abortBattleshipForPlayer(playerId, reason) {
  clearBattleshipInvites(playerId)

  const matchId = battleshipMatchByPlayer.get(playerId)
  if (!matchId) return

  const match = battleshipMatches.get(matchId)
  if (!match) return

  // Partida já terminou: apenas libera os jogadores para um novo desafio.
  if (match.phase === 'over') {
    dropBattleshipMatch(matchId)
    return
  }

  const otherId = battleshipOtherId(match, playerId)
  const winnerId = match.phase === 'playing' ? otherId : null
  abortBattleshipMatch(matchId, reason, winnerId)
}

/** Confere coordenada inteira dentro do tabuleiro. */
function battleshipCoordinate(value) {
  const n = Number(value)
  return Number.isInteger(n) && n >= 0 && n < BATTLESHIP_SIZE ? n : null
}

/**
 * Valida a frota enviada pelo cliente: 5 navios, tamanhos corretos, células
 * contíguas em linha reta, dentro do tabuleiro e sem sobreposição.
 */
function validateBattleshipShips(rawShips) {
  if (!Array.isArray(rawShips) || rawShips.length !== BATTLESHIP_SHIPS.length) {
    return null
  }

  const occupied = new Set()
  const result = []

  for (const definition of BATTLESHIP_SHIPS) {
    const raw = rawShips.find((ship) => ship?.id === definition.id)
    if (!raw || !Array.isArray(raw.cells)) return null
    if (raw.cells.length !== definition.length) return null

    const cells = []
    for (const cell of raw.cells) {
      const x = battleshipCoordinate(cell?.x)
      const y = battleshipCoordinate(cell?.y)
      if (x == null || y == null) return null
      const key = battleshipKey(x, y)
      if (occupied.has(key)) return null
      occupied.add(key)
      cells.push({ x, y })
    }

    const sameX = cells.every((cell) => cell.x === cells[0].x)
    const sameY = cells.every((cell) => cell.y === cells[0].y)
    if (!sameX && !sameY) return null

    const sorted = [...cells].sort((a, b) =>
      sameX ? a.y - b.y : a.x - b.x
    )
    for (let i = 1; i < sorted.length; i++) {
      const previous = sorted[i - 1]
      const current = sorted[i]
      const step = sameX ? current.y - previous.y : current.x - previous.x
      if (step !== 1) return null
    }

    result.push({
      id: definition.id,
      name: definition.name,
      length: definition.length,
      cells,
    })
  }

  return result
}

// ---------------------------------------------------------------------------
// Express + HTTP
// ---------------------------------------------------------------------------
const app = express()

// CORS liberado: no MVP o client roda em outra porta (Vite 5173).
app.use(cors({ origin: '*' }))
app.use(express.json())

function roomCount() {
  return new Set([...players.values()].map((player) => player.room)).size
}

app.get('/', (_req, res) => {
  res.json({
    name: 'iCAV server',
    status: 'online',
    players: players.size,
    rooms: roomCount(),
    uptime: Math.round(process.uptime()),
  })
})

app.get('/health', (_req, res) => {
  res.json({ ok: true, players: players.size, rooms: roomCount() })
})

const httpServer = http.createServer(app)

// ---------------------------------------------------------------------------
// Socket.io
// ---------------------------------------------------------------------------
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  // Heartbeat tolerante. Timeouts curtos derrubam conexões vivas em redes
  // móveis/instáveis e disparam reconexões em cascata; 25s/20s são os padrões
  // do Socket.io e reduzem esses falsos positivos.
  pingInterval: 25_000,
  pingTimeout: 20_000,
})

// ---------------------------------------------------------------------------
// Presença: saída com carência
// ---------------------------------------------------------------------------

/** Cancela uma saída agendada (o jogador reconectou a tempo). */
function cancelScheduledLeave(id) {
  const timer = pendingLeaves.get(id)
  if (!timer) return
  clearTimeout(timer)
  pendingLeaves.delete(id)
}

/** Remove o jogador agora e avisa todos (saída explícita ou carência vencida). */
function removePlayerNow(id, reason) {
  const player = players.get(id)
  if (!player) return

  cancelScheduledLeave(id)
  abortBattleshipForPlayer(id, 'player-left')
  players.delete(id)

  // Se o socket ainda está conectado (saída explícita), sai da room da sala.
  const oldSocket = io.sockets.sockets.get(id)
  if (oldSocket) oldSocket.leave(roomChannel(player.room))

  emitRoom(player.room, 'player:left', { id: player.id })
  emitRoom(
    player.room,
    'chat:message',
    systemMessage(`${player.name} saiu da sala`)
  )

  console.log(
    `[leave] ${player.name} (${player.id}) sala=${player.room} motivos=${reason} | jogadores: ${players.size}`
  )
}

/**
 * Agenda a saída após uma queda de socket. Durante a carência o jogador
 * continua no estado (avatar congelado); se reconectar, o assento é retomado
 * e nada é anunciado no chat.
 */
function scheduleLeave(id, reason) {
  if (pendingLeaves.has(id)) return

  const timer = setTimeout(() => {
    pendingLeaves.delete(id)
    removePlayerNow(id, reason)
  }, DISCONNECT_GRACE_MS)

  pendingLeaves.set(id, timer)
}

io.on('connection', (socket) => {
  // Avisa o cliente qual é o ID de socket dele (útil para depuração).
  socket.emit('session', { id: socket.id })

  // -------------------------------------------------------------------------
  // ENTRAR NA SALA
  // O jogador só existe no estado do servidor após esse evento.
  // -------------------------------------------------------------------------
  socket.on('player:join', (payload, ack) => {
    const clientId = sanitizeClientId(payload?.clientId)
    const name = sanitizeName(payload?.name)
    const room = resolveRoom(payload?.room)

    if (!room) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Sala não encontrada. Escolha Itarget ou Convidados.' })
      }
      return
    }

    if (!roomPasswordOk(room, payload?.password)) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Senha da sala incorreta.' })
      }
      return
    }

    // Evita "join" duplicado do mesmo socket (ex.: pedido repetido).
    const existing = players.get(socket.id)
    if (existing) {
      existing.clientId = clientId || existing.clientId
      // Reenvia o estado completo da sala atual para o cliente.
      socket.emit('init', {
        self: publicPlayer(existing),
        players: playersInRoom(existing.room).map(publicPlayer),
        poops: publicPoops(existing.room),
        room: existing.room,
      })
      if (typeof ack === 'function') {
        ack({
          ok: true,
          selfId: socket.id,
          room: existing.room,
          alreadyJoined: true,
        })
      }
      return
    }

    // Reconexão da MESMA página: reaproveita o assento, mantém cor/posição e
    // não anuncia nada no chat. É o que impede uma rede instável de lotar o
    // chat com "entrou/saiu" repetidos.
    const resumable = findResumablePlayer(clientId, name, room)
    if (resumable) {
      const previousId = resumable.id
      cancelScheduledLeave(previousId)

      // Partidas não sobrevivem à troca de id do socket: encerra para os dois
      // lados (o oponente é avisado) e limpa convites pendentes.
      const activeMatchId = battleshipMatchByPlayer.get(previousId) ?? null
      abortBattleshipForPlayer(previousId, 'reconnect')
      if (activeMatchId) {
        socket.emit('battleship:aborted', {
          matchId: activeMatchId,
          reason: 'reconnect',
          winnerId: null,
        })
      }

      players.delete(previousId)
      resumable.id = socket.id
      resumable.clientId = clientId || resumable.clientId
      resumable.name = name
      resumable.room = room
      socket.join(roomChannel(room))

      if (payload?.gender === 'female' || payload?.gender === 'male') {
        resumable.gender = payload.gender
      }

      // O cliente envia a posição atual para não "teleportar" no retorno.
      const resume = payload?.resume
      if (
        resume != null &&
        Number.isFinite(Number(resume.x)) &&
        Number.isFinite(Number(resume.z))
      ) {
        resumable.x = clamp(Number(resume.x), -FLOOR_HALF, FLOOR_HALF)
        resumable.z = clamp(Number(resume.z), -FLOOR_HALF, FLOOR_HALF)
        resumable.rotation = safeNumber(resume.rotation, resumable.rotation)
      }

      if (resume && 'seatId' in resume) {
        resumable.seatId = sanitizeSeatId(resume.seatId) || null
      }

      if (typeof payload?.micOn === 'boolean') resumable.micOn = payload.micOn
      if (typeof payload?.camOn === 'boolean') resumable.camOn = payload.camOn
      if (typeof payload?.screenOn === 'boolean') {
        resumable.screenOn = payload.screenOn
      }

      players.set(socket.id, resumable)

      socket.emit('init', {
        self: publicPlayer(resumable),
        players: playersInRoom(room).map(publicPlayer),
        poops: publicPoops(room),
        room,
      })

      // Os demais da sala trocam o id antigo pelo novo, sem mensagens.
      socket.to(roomChannel(room)).emit('player:rejoined', {
        previousId,
        player: publicPlayer(resumable),
      })

      if (typeof ack === 'function') {
        ack({ ok: true, selfId: resumable.id, room, resumed: true })
      }

      console.log(
        `[resume] ${resumable.name} (${previousId} -> ${resumable.id}) sala=${room}`
      )
      return
    }

    // Aparência do avatar. Qualquer valor desconhecido cai em "male", o que
    // também mantém compatibilidade com clientes antigos (que não enviam nada).
    const gender = payload?.gender === 'female' ? 'female' : 'male'
    const spawn = pickSpawn(room)

    // Reconexão: o cliente pode enviar a posição onde estava para não
    // "teleportar" para um spawn aleatório após uma queda breve de rede.
    const resume = payload?.resume
    const canResume =
      resume != null &&
      Number.isFinite(Number(resume.x)) &&
      Number.isFinite(Number(resume.z))

    /** @type {Player} */
    const player = {
      id: socket.id,
      name,
      color: pickColor(room),
      gender,
      clientId,
      room,
      x: canResume
        ? clamp(Number(resume.x), -FLOOR_HALF, FLOOR_HALF)
        : spawn.x,
      z: canResume
        ? clamp(Number(resume.z), -FLOOR_HALF, FLOOR_HALF)
        : spawn.z,
      rotation: canResume
        ? safeNumber(resume.rotation, Math.random() * Math.PI * 2)
        : Math.random() * Math.PI * 2,
      // Estado inicial de mídia (pode vir do cliente na reconexão).
      micOn: typeof payload?.micOn === 'boolean' ? payload.micOn : true,
      camOn: typeof payload?.camOn === 'boolean' ? payload.camOn : true,
      screenOn:
        typeof payload?.screenOn === 'boolean' ? payload.screenOn : false,
      seatId: canResume ? sanitizeSeatId(resume.seatId) || null : null,
      knockedUntil: 0,
      joinedAt: Date.now(),
    }

    players.set(socket.id, player)
    socket.join(roomChannel(room))

    // 1) Para quem acabou de entrar: o "self" + os jogadores da mesma sala.
    socket.emit('init', {
      self: publicPlayer(player),
      players: playersInRoom(room).map(publicPlayer),
      poops: publicPoops(room),
      room,
    })

    // 2) Para os demais da sala: apenas o novo jogador.
    socket.to(roomChannel(room)).emit('player:joined', {
      player: publicPlayer(player),
    })

    // 3) Mensagem de sistema no chat da sala.
    emitRoom(
      room,
      'chat:message',
      systemMessage(`${player.name} entrou na sala`)
    )

    if (typeof ack === 'function') {
      ack({ ok: true, selfId: player.id, room })
    }

    console.log(
      `[join] ${player.name} (${player.id}) sala=${room} | jogadores: ${players.size}`
    )
  })

  // -------------------------------------------------------------------------
  // MOVIMENTO
  // O cliente envia ~15x por segundo. Repassamos para os outros clientes.
  // -------------------------------------------------------------------------
  socket.on('player:move', (data) => {
    const player = players.get(socket.id)
    if (!player) return // ainda não entrou na sala
    if (Date.now() < (player.knockedUntil ?? 0)) return // caído não anda

    player.x = clamp(safeNumber(data?.x, player.x), -FLOOR_HALF, FLOOR_HALF)
    player.z = clamp(safeNumber(data?.z, player.z), -FLOOR_HALF, FLOOR_HALF)
    player.rotation = safeNumber(data?.rotation, player.rotation)

    socket.to(roomChannel(player.room)).emit('player:moved', {
      id: player.id,
      x: player.x,
      z: player.z,
      rotation: player.rotation,
    })
  })

  // -------------------------------------------------------------------------
  // SENTAR / LEVANTAR
  // O cliente envia o id do assento (null quando está de pé) junto com a
  // posição/rotação correspondente. Repassamos para os demais clientes.
  // -------------------------------------------------------------------------
  socket.on('player:sit', (data) => {
    const player = players.get(socket.id)
    if (!player) return

    player.seatId = sanitizeSeatId(data?.seatId) || null
    player.x = clamp(safeNumber(data?.x, player.x), -FLOOR_HALF, FLOOR_HALF)
    player.z = clamp(safeNumber(data?.z, player.z), -FLOOR_HALF, FLOOR_HALF)
    player.rotation = safeNumber(data?.rotation, player.rotation)

    socket.to(roomChannel(player.room)).emit('player:seated', {
      id: player.id,
      seatId: player.seatId,
      x: player.x,
      z: player.z,
      rotation: player.rotation,
    })
  })

  // -------------------------------------------------------------------------
  // BATER EM OUTRO JOGADOR
  // Alcance curto: o alvo cai por 5 segundos e depois se levanta sozinho.
  // -------------------------------------------------------------------------
  socket.on('player:hit', (payload) => {
    const player = players.get(socket.id)
    if (!player) return

    const targetId =
      typeof payload?.targetId === 'string' ? payload.targetId : ''
    if (!targetId || targetId === socket.id) return

    const target = players.get(targetId)
    if (!target || target.room !== player.room) return

    const now = Date.now()
    if (now < (player.knockedUntil ?? 0)) return // caído não bate
    if (now - (socket.data.lastHitAt ?? 0) < HIT_COOLDOWN_MS) return

    const distance = Math.hypot(target.x - player.x, target.z - player.z)
    if (distance > HIT_RANGE) return

    socket.data.lastHitAt = now
    target.knockedUntil = now + KNOCK_DURATION_MS

    // Se o alvo estava sentado, sai do assento ao cair.
    if (target.seatId) {
      target.seatId = null
      emitRoom(player.room, 'player:seated', {
        id: target.id,
        seatId: null,
        x: target.x,
        z: target.z,
        rotation: target.rotation,
      })
    }

    emitRoom(player.room, 'player:knocked', {
      id: target.id,
      by: player.id,
      durationMs: KNOCK_DURATION_MS,
    })

    emitRoom(
      player.room,
      'chat:message',
      systemMessage(`${player.name} bateu em ${target.name} 🥊`)
    )
  })

  // -------------------------------------------------------------------------
  // AGACHAR E DEFECAR (Shift + Y)
  // O bolo fica no chão por 20 segundos e depois é removido para todos.
  // -------------------------------------------------------------------------
  socket.on('player:poop', () => {
    const player = players.get(socket.id)
    if (!player) return

    const now = Date.now()
    if (now < (player.knockedUntil ?? 0)) return // caído não usa Y
    if (now - (socket.data.lastPoopAt ?? 0) < POOP_COOLDOWN_MS) return
    socket.data.lastPoopAt = now

    if (player.seatId) {
      player.seatId = null
      emitRoom(player.room, 'player:seated', {
        id: player.id,
        seatId: null,
        x: player.x,
        z: player.z,
        rotation: player.rotation,
      })
    }

    // Deixa o bolo ao lado dos pés, deslocado para o lado da câmera.
    const x = clamp(player.x + POOP_OFFSET, -FLOOR_HALF, FLOOR_HALF)
    const z = clamp(player.z + POOP_OFFSET, -FLOOR_HALF, FLOOR_HALF)

    const id = randomUUID()
    const expiresAt = now + POOP_DURATION_MS
    poops.set(id, { id, x, z, by: player.id, room: player.room, expiresAt })

    const timer = setTimeout(() => removePoopNow(id), POOP_DURATION_MS)
    poopTimers.set(id, timer)

    emitRoom(player.room, 'player:pooped', {
      id: player.id,
      poopId: id,
      x,
      z,
      durationMs: POOP_DURATION_MS,
    })
  })

  // -------------------------------------------------------------------------
  // ACENAR / CHAMAR UM JOGADOR
  // O avatar do autor acena para todos, mas o som/aviso de chamada vai apenas
  // para o jogador escolhido (`io.to(targetId)`).
  // -------------------------------------------------------------------------
  socket.on('player:call', (payload) => {
    const player = players.get(socket.id)
    if (!player) return

    const targetId =
      typeof payload?.targetId === 'string' ? payload.targetId : ''
    if (!targetId || targetId === socket.id) return

    const target = players.get(targetId)
    if (!target || target.room !== player.room) return

    const now = Date.now()
    if (now - (socket.data.lastCallAt ?? 0) < WAVE_COOLDOWN_MS) return
    socket.data.lastCallAt = now

    emitRoom(player.room, 'player:waved', {
      id: player.id,
      targetId: target.id,
    })
    io.to(target.id).emit('player:called', {
      from: player.id,
      name: player.name,
      color: player.color,
    })

    // Registra no histórico do chat quem acenou e para quem.
    emitRoom(
      player.room,
      'chat:message',
      systemMessage(`${player.name} acenou para ${target.name} 👋`)
    )
  })

  // -------------------------------------------------------------------------
  // ESTADO DE MICROFONE / CÂMERA / TELA
  // Avisa os demais se o jogador está com o microfone/câmera habilitados e
  // se está compartilhando a tela. A mídia em si NÃO passa pelo servidor.
  // -------------------------------------------------------------------------
  socket.on('player:media', (data) => {
    const player = players.get(socket.id)
    if (!player) return

    player.micOn = Boolean(data?.micOn)
    player.camOn = Boolean(data?.camOn)
    player.screenOn = Boolean(data?.screenOn)

    socket.to(roomChannel(player.room)).emit('player:media', {
      id: player.id,
      micOn: player.micOn,
      camOn: player.camOn,
      screenOn: player.screenOn,
    })
  })

  // -------------------------------------------------------------------------
  // SILENCIAR O MICROFONE DE OUTRO JOGADOR (para todos)
  // O servidor marca o alvo como micOn=false, avisa a todos (o ícone de mic
  // muda) e pede ao cliente do alvo que desligue a faixa de áudio de verdade.
  // A mídia continua P2P: o evento só faz o alvo parar de transmitir.
  // -------------------------------------------------------------------------
  socket.on('player:force-mute', (payload) => {
    const player = players.get(socket.id)
    if (!player) return // ainda não entrou na sala

    const targetId =
      typeof payload?.targetId === 'string' ? payload.targetId : ''
    if (!targetId || targetId === socket.id) return

    const target = players.get(targetId)
    if (!target || target.room !== player.room || !target.micOn) return

    // Anti-spam: no máximo um mute a cada 400 ms por jogador.
    const now = Date.now()
    if (now - (socket.data.lastForceMuteAt ?? 0) < 400) return
    socket.data.lastForceMuteAt = now

    target.micOn = false

    // Todos da sala (inclusive quem pediu) atualizam o ícone do alvo.
    emitRoom(player.room, 'player:media', {
      id: target.id,
      micOn: target.micOn,
      camOn: target.camOn,
      screenOn: target.screenOn,
    })

    // Só o cliente do alvo precisa parar a faixa de áudio local.
    io.to(target.id).emit('player:force-mute', { by: player.name })

    // Deixa claro no chat por que o microfone do jogador desligou.
    emitRoom(
      player.room,
      'chat:message',
      systemMessage(
        `${player.name} silenciou o microfone de ${target.name}`
      )
    )
  })

  // -------------------------------------------------------------------------
  // SINALIZAÇÃO WEBRTC (áudio/vídeo real)
  // O servidor é apenas um "correio": repassa ofertas, respostas e candidatos
  // ICE entre dois jogadores. O áudio/vídeo vai direto de navegador para
  // navegador (P2P), sem passar pelo Node.
  // -------------------------------------------------------------------------
  socket.on('rtc:signal', (payload) => {
    const player = players.get(socket.id)
    if (!player) return // ainda não entrou na sala

    const targetId = typeof payload?.to === 'string' ? payload.to : ''
    if (!targetId || targetId === socket.id) return

    const target = players.get(targetId)
    // Só sinaliza para jogadores da mesma sala (o alvo pode já ter saído).
    if (!target || target.room !== player.room) return

    const data = payload?.data
    if (!data || typeof data !== 'object') return

    // Limites defensivos: SDPs legítimos têm alguns KB. Evita que um cliente
    // malicioso use o relay para inflar memória/banda dos outros.
    if (typeof data.sdp === 'string' && data.sdp.length > 20_000) return
    const candidate = data.candidate?.candidate
    if (typeof candidate === 'string' && candidate.length > 2_000) return

    io.to(targetId).emit('rtc:signal', { from: socket.id, data })
  })

  // -------------------------------------------------------------------------
  // CHAT DE TEXTO
  // -------------------------------------------------------------------------
  socket.on('chat:message', (payload) => {
    const player = players.get(socket.id)
    if (!player) return

    const now = Date.now()
    if (now - (socket.data.lastChatAt ?? 0) < CHAT_COOLDOWN_MS) return
    socket.data.lastChatAt = now

    const text = String(payload?.text ?? '')
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .trim()
      .slice(0, 300)

    if (!text) return

    emitRoom(player.room, 'chat:message', {
      id: randomUUID(),
      playerId: player.id,
      name: player.name,
      color: player.color,
      text,
      ts: now,
    })
  })

  // -------------------------------------------------------------------------
  // BATALHA NAVAL
  // Partidas 1x1 isoladas por sala. O servidor guarda as frotas e valida cada
  // tiro, então nenhum cliente vê a frota do outro antes da hora.
  // -------------------------------------------------------------------------
  socket.on('battleship:invite', (payload, ack) => {
    const player = players.get(socket.id)
    if (!player) return

    const targetId =
      typeof payload?.targetId === 'string' ? payload.targetId : ''
    const target = players.get(targetId)

    if (!target || target.room !== player.room) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Jogador não encontrado.' })
      }
      return
    }

    if (
      battleshipMatchByPlayer.has(player.id) ||
      battleshipMatchByPlayer.has(target.id)
    ) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Um dos jogadores já está em partida.' })
      }
      return
    }

    // Um convite por vez: limpa convites antigos do autor e do alvo.
    clearBattleshipInvites(player.id)
    clearBattleshipInvites(target.id)

    battleshipInvites.set(target.id, {
      fromId: player.id,
      room: player.room,
      createdAt: Date.now(),
    })

    emitToPlayer(target.id, 'battleship:invited', {
      fromId: player.id,
      name: player.name,
      color: player.color,
    })

    if (typeof ack === 'function') ack({ ok: true })
  })

  socket.on('battleship:invite-response', (payload, ack) => {
    const player = players.get(socket.id)
    if (!player) return

    const fromId = typeof payload?.fromId === 'string' ? payload.fromId : ''
    const accept = payload?.accept === true
    const invite = battleshipInvites.get(player.id)

    if (!invite || invite.fromId !== fromId) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Convite expirado.' })
      }
      return
    }

    battleshipInvites.delete(player.id)

    const challenger = players.get(fromId)
    if (!challenger || challenger.room !== player.room) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Quem desafiou saiu da sala.' })
      }
      return
    }

    if (!accept) {
      emitToPlayer(challenger.id, 'battleship:invite-declined', {
        byId: player.id,
        name: player.name,
      })
      if (typeof ack === 'function') ack({ ok: true })
      return
    }

    if (
      battleshipMatchByPlayer.has(challenger.id) ||
      battleshipMatchByPlayer.has(player.id)
    ) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Um dos jogadores já está em partida.' })
      }
      return
    }

    const matchId = randomUUID()
    const match = {
      id: matchId,
      room: player.room,
      phase: 'placing',
      turn: null,
      players: {
        [challenger.id]: {
          id: challenger.id,
          name: challenger.name,
          color: challenger.color,
          ships: null,
          shots: new Set(),
        },
        [player.id]: {
          id: player.id,
          name: player.name,
          color: player.color,
          ships: null,
          shots: new Set(),
        },
      },
    }

    battleshipMatches.set(matchId, match)
    battleshipMatchByPlayer.set(challenger.id, matchId)
    battleshipMatchByPlayer.set(player.id, matchId)

    for (const id of Object.keys(match.players)) {
      const self = match.players[id]
      const otherId = battleshipOtherId(match, id)
      const other = match.players[otherId]
      emitToPlayer(id, 'battleship:start', {
        matchId,
        selfId: self.id,
        opponent: battleshipPlayerInfo(other),
        size: BATTLESHIP_SIZE,
        ships: BATTLESHIP_SHIPS,
      })
    }

    if (typeof ack === 'function') ack({ ok: true, matchId })
  })

  socket.on('battleship:invite-cancel', (payload) => {
    const player = players.get(socket.id)
    if (!player) return

    const targetId =
      typeof payload?.targetId === 'string' ? payload.targetId : ''
    const invite = battleshipInvites.get(targetId)
    if (!invite || invite.fromId !== player.id) return

    battleshipInvites.delete(targetId)
    emitToPlayer(targetId, 'battleship:invite-cancelled', {
      fromId: player.id,
    })
  })

  socket.on('battleship:place', (payload, ack) => {
    const player = players.get(socket.id)
    if (!player) return

    const matchId = typeof payload?.matchId === 'string' ? payload.matchId : ''
    const match = battleshipMatches.get(matchId)
    if (!match || !match.players[player.id]) return
    if (match.phase !== 'placing') {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'A partida já começou.' })
      }
      return
    }

    const ships = validateBattleshipShips(payload?.ships)
    if (!ships) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Posicionamento inválido.' })
      }
      return
    }

    match.players[player.id].ships = ships
    emitToPlayer(player.id, 'battleship:placed', { matchId })

    const ids = Object.keys(match.players)
    const everyoneReady = ids.every((id) => match.players[id].ships)

    if (everyoneReady) {
      match.phase = 'playing'
      match.turn = ids[Math.random() < 0.5 ? 0 : 1]
      for (const id of ids) {
        emitToPlayer(id, 'battleship:ready', {
          matchId,
          turn: match.turn,
        })
      }
    }

    if (typeof ack === 'function') ack({ ok: true })
  })

  socket.on('battleship:fire', (payload, ack) => {
    const player = players.get(socket.id)
    if (!player) return

    const matchId = typeof payload?.matchId === 'string' ? payload.matchId : ''
    const match = battleshipMatches.get(matchId)
    if (!match || !match.players[player.id]) return

    if (match.phase !== 'playing') {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'A partida não está em andamento.' })
      }
      return
    }

    if (match.turn !== player.id) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Não é a sua vez.' })
      }
      return
    }

    const x = battleshipCoordinate(payload?.x)
    const y = battleshipCoordinate(payload?.y)
    if (x == null || y == null) return

    const shooter = match.players[player.id]
    const key = battleshipKey(x, y)
    if (shooter.shots.has(key)) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Você já atirou nessa célula.' })
      }
      return
    }

    shooter.shots.add(key)

    const opponentId = battleshipOtherId(match, player.id)
    const opponent = match.players[opponentId]
    const ship = opponent.ships.find((candidate) =>
      candidate.cells.some((cell) => cell.x === x && cell.y === y)
    )

    let result = 'miss'
    let sunkShip = null

    if (ship) {
      result = 'hit'
      const sunk = ship.cells.every((cell) =>
        shooter.shots.has(battleshipKey(cell.x, cell.y))
      )
      if (sunk) {
        result = 'sunk'
        sunkShip = { id: ship.id, name: ship.name, cells: ship.cells }
      }
    }

    const allSunk = opponent.ships.every((candidate) =>
      candidate.cells.every((cell) =>
        shooter.shots.has(battleshipKey(cell.x, cell.y))
      )
    )

    const winnerId = allSunk ? player.id : null
    if (winnerId) {
      match.phase = 'over'
      match.turn = null
    } else if (result === 'miss') {
      // Regra clássica: acertou, joga de novo; errou, passa a vez.
      match.turn = opponentId
    } else {
      match.turn = player.id
    }

    const event = {
      matchId,
      by: player.id,
      x,
      y,
      result,
      sunkShip,
      turn: match.turn,
      winnerId,
    }

    for (const id of Object.keys(match.players)) {
      emitToPlayer(id, 'battleship:shot', event)
    }

    // Partida encerrada: libera os dois jogadores para um novo desafio. O
    // cliente mantém o resultado na tela até o jogador fechar o painel.
    if (winnerId) dropBattleshipMatch(matchId)

    if (typeof ack === 'function') ack({ ok: true })
  })

  socket.on('battleship:leave', () => {
    abortBattleshipForPlayer(socket.id, 'player-left')
  })

  // -------------------------------------------------------------------------
  // SAIR / DESCONECTAR
  // `player:leave` é o botão "Sair": o jogador volta para a tela de login sem
  // fechar o socket e a saída é anunciada na hora. No disconnect (aba fechada,
  // queda de rede etc.) esperamos a carência: se a página reconectar, o
  // assento é retomado e o chat não recebe "saiu/entrou" repetidos.
  // -------------------------------------------------------------------------
  socket.on('player:leave', () => removePlayerNow(socket.id, 'leave'))

  socket.on('disconnect', (reason) => {
    if (players.has(socket.id)) scheduleLeave(socket.id, reason)
  })
})

// ---------------------------------------------------------------------------
// Start / shutdown
// ---------------------------------------------------------------------------
httpServer.listen(PORT, () => {
  console.log('')
  console.log('  iCAV server')
  console.log(`  HTTP/Socket.io: http://localhost:${PORT}`)
  console.log(`  Health check : http://localhost:${PORT}/health`)
  console.log('')
})

function shutdown() {
  console.log('\nEncerrando servidor...')
  io.close()
  httpServer.close(() => process.exit(0))
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
