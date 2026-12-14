/**
 * ============================================================================
 *  EchoCAV - Servidor de presença/multiplayer
 * ============================================================================
 *  Responsabilidades deste arquivo:
 *   1. Subir um servidor HTTP (Express) apenas para health-check/boas-vindas.
 *   2. Anexar o Socket.io ao mesmo servidor HTTP (mesma porta).
 *   3. Manter em memória a lista de jogadores conectados (posição, rotação,
 *      nome, cor, estado de mic/câmera) e a sala de cada um.
 *   4. Repassar eventos de movimento, mídia e chat apenas para a sala do
 *      jogador (mesmo espaço 3D, mas instâncias independentes).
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

/** Nome de sala máximo aceito (mesma regra do client). */
const MAX_ROOM_LENGTH = 24

/** Sala usada quando o cliente não envia nada (ou envia vazio). */
const DEFAULT_ROOM = 'Principal'

/** Intervalo mínimo entre mensagens de chat de um mesmo jogador (anti-spam). */
const CHAT_COOLDOWN_MS = 350

/**
 * Carência entre a queda do socket e o anúncio de saída no chat. Se a página
 * reconectar nesse intervalo, o assento é retomado sem mensagens (evita que
 * uma rede instável encha o chat de "entrou/saiu").
 */
const DISCONNECT_GRACE_MS = 8_000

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
 * @property {string} room
 * @property {string} roomKey
 * @property {string} clientId
 * @property {number} x
 * @property {number} z
 * @property {number} rotation
 * @property {boolean} micOn
 * @property {boolean} camOn
 * @property {boolean} screenOn
 * @property {number} joinedAt
 */

/** @type {Map<string, Player>} */
const players = new Map()

/** Saídas agendadas: id do socket antigo -> timer da carência. */
const pendingLeaves = new Map()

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
 * Normaliza o nome da sala: mesmo tratamento do nome (sem controles/espaços
 * extras) e fallback "Principal" quando vazio.
 */
function sanitizeRoom(rawRoom) {
  const cleaned = String(rawRoom ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ROOM_LENGTH)

  return cleaned || DEFAULT_ROOM
}

/**
 * Chave interna da sala (usada no Socket.io e na comparação). Minúscula para
 * que "Sala 1", "sala 1" e " SALA  1 " caiam no mesmo escritório.
 */
function roomKey(room) {
  return room.toLowerCase()
}

/** Jogadores de uma sala (a lista global inclui todas as salas). */
function playersInRoom(key) {
  return [...players.values()].filter((p) => p.roomKey === key)
}

/**
 * Versão pública do jogador (sem campos internos de controle). É o que
 * trafega pelo Socket.io e o que o client guarda no store.
 */
function publicPlayer(player) {
  return {
    id: player.id,
    name: player.name,
    color: player.color,
    gender: player.gender,
    room: player.room,
    x: player.x,
    z: player.z,
    rotation: player.rotation,
    micOn: player.micOn,
    camOn: player.camOn,
    screenOn: player.screenOn,
  }
}

/** Id efêmero da página, usado para retomar o assento após uma reconexão. */
function sanitizeClientId(raw) {
  if (typeof raw !== 'string') return ''
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
}

/**
 * Procura o assento anterior desta mesma página (mesmo `clientId` e sala).
 * O id vive na memória do client: existe apenas quando a página continua
 * aberta e o socket apenas reconectou, nunca entre abas diferentes.
 */
function findResumablePlayer(clientId, key) {
  if (!clientId) return null
  for (const player of players.values()) {
    if (player.clientId === clientId && player.roomKey === key) return player
  }
  return null
}

/** Escolhe a primeira cor ainda não usada na sala; se todas estiverem em uso, sorteia. */
function pickColor(key) {
  const used = new Set(playersInRoom(key).map((p) => p.color))
  const free = PLAYER_COLORS.find((color) => !used.has(color))
  if (free) return free
  return PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)]
}

/**
 * Escolhe o ponto de spawn mais distante dos jogadores já presentes na sala.
 * Assim evitamos que todo mundo nasça praticamente no mesmo lugar.
 */
function pickSpawn(key) {
  const alive = playersInRoom(key)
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
// Express + HTTP
// ---------------------------------------------------------------------------
const app = express()

// CORS liberado: no MVP o client roda em outra porta (Vite 5173).
app.use(cors({ origin: '*' }))
app.use(express.json())

app.get('/', (_req, res) => {
  res.json({
    name: 'EchoCAV server',
    status: 'online',
    players: players.size,
    rooms: new Set([...players.values()].map((p) => p.roomKey)).size,
    uptime: Math.round(process.uptime()),
  })
})

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    players: players.size,
    rooms: new Set([...players.values()].map((p) => p.roomKey)).size,
  })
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

/** Remove o jogador agora e avisa a sala (saída explícita ou carência vencida). */
function removePlayerNow(id, reason) {
  const player = players.get(id)
  if (!player) return

  cancelScheduledLeave(id)
  players.delete(id)

  io.sockets.sockets.get(id)?.leave(player.roomKey)

  // Só quem estava na mesma sala precisa ver a saída.
  io.to(player.roomKey).emit('player:left', { id: player.id })
  io.to(player.roomKey).emit(
    'chat:message',
    systemMessage(`${player.name} saiu da sala`)
  )

  console.log(
    `[leave] ${player.name} (${player.id}) motivos=${reason} | sala="${player.room}" | jogadores na sala: ${playersInRoom(player.roomKey).length}`
  )
}

/**
 * Agenda a saída após uma queda de socket. Durante a carência o jogador
 * continua na sala (avatar congelado); se reconectar, o assento é retomado e
 * nada é anunciado no chat.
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
    const room = sanitizeRoom(payload?.room)
    const key = roomKey(room)
    const clientId = sanitizeClientId(payload?.clientId)

    // Evita "join" duplicado do mesmo socket (ex.: pedido repetido).
    const existing = players.get(socket.id)
    if (existing) {
      if (existing.roomKey === key) {
        existing.clientId = clientId || existing.clientId
        // Reenvia o estado completo e a lista da MESMA sala.
        socket.emit('init', {
          self: publicPlayer(existing),
          players: playersInRoom(key).map(publicPlayer),
        })
        if (typeof ack === 'function') {
          ack({ ok: true, selfId: socket.id, alreadyJoined: true })
        }
        return
      }

      // Sala diferente: sai da sala antiga (avisando quem ficou) e recria o
      // jogador na nova. Na prática só acontece se o cliente trocar de sala
      // sem passar pelo botão "Sair".
      removePlayerNow(existing.id, 'switch-room')
    }

    // Reconexão da MESMA página (o clientId vive na memória do client):
    // reaproveita o assento, mantém cor e posição e não anuncia nada no chat.
    // É o que impede uma rede instável de encher o chat de "entrou/saiu".
    const resumable = findResumablePlayer(clientId, key)
    if (resumable) {
      const previousId = resumable.id
      cancelScheduledLeave(previousId)

      players.delete(previousId)
      resumable.id = socket.id
      resumable.clientId = clientId
      resumable.name = sanitizeName(payload?.name)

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

      if (typeof payload?.micOn === 'boolean') resumable.micOn = payload.micOn
      if (typeof payload?.camOn === 'boolean') resumable.camOn = payload.camOn
      if (typeof payload?.screenOn === 'boolean') {
        resumable.screenOn = payload.screenOn
      }

      players.set(socket.id, resumable)
      socket.join(key)

      socket.emit('init', {
        self: publicPlayer(resumable),
        players: playersInRoom(key).map(publicPlayer),
      })

      // Os demais trocam o id antigo pelo novo, sem mensagens de sistema.
      socket.to(key).emit('player:rejoined', {
        previousId,
        player: publicPlayer(resumable),
      })

      if (typeof ack === 'function') {
        ack({ ok: true, selfId: resumable.id, resumed: true })
      }

      console.log(
        `[resume] ${resumable.name} (${previousId} -> ${resumable.id}) | sala="${resumable.room}"`
      )
      return
    }

    const name = sanitizeName(payload?.name)
    // Aparência do avatar. Qualquer valor desconhecido cai em "male", o que
    // também mantém compatibilidade com clientes antigos (que não enviam nada).
    const gender = payload?.gender === 'female' ? 'female' : 'male'
    const spawn = pickSpawn(key)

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
      color: pickColor(key),
      gender,
      room,
      roomKey: key,
      clientId,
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
      joinedAt: Date.now(),
    }

    players.set(socket.id, player)
    // Entra na "room" do Socket.io: daqui pra frente os eventos da sala usam
    // `io.to(key)` (todos) e `socket.to(key)` (todos menos o próprio).
    socket.join(key)

    // 1) Para quem acabou de entrar: o "self" + a lista da MESMA sala.
    socket.emit('init', {
      self: publicPlayer(player),
      players: playersInRoom(key).map(publicPlayer),
    })

    // 2) Para os demais da sala: apenas o novo jogador.
    socket.to(key).emit('player:joined', { player: publicPlayer(player) })

    // 3) Mensagem de sistema no chat para todos da sala.
    io.to(key).emit(
      'chat:message',
      systemMessage(`${player.name} entrou na sala`)
    )

    if (typeof ack === 'function') {
      ack({ ok: true, selfId: player.id })
    }

    console.log(
      `[join] ${player.name} (${player.id}) | sala="${room}" | jogadores na sala: ${playersInRoom(key).length}`
    )
  })

  // -------------------------------------------------------------------------
  // MOVIMENTO
  // O cliente envia ~15x por segundo. Repassamos para os outros clientes.
  // -------------------------------------------------------------------------
  socket.on('player:move', (data) => {
    const player = players.get(socket.id)
    if (!player) return // ainda não entrou na sala

    player.x = clamp(safeNumber(data?.x, player.x), -FLOOR_HALF, FLOOR_HALF)
    player.z = clamp(safeNumber(data?.z, player.z), -FLOOR_HALF, FLOOR_HALF)
    player.rotation = safeNumber(data?.rotation, player.rotation)

    socket.to(player.roomKey).emit('player:moved', {
      id: player.id,
      x: player.x,
      z: player.z,
      rotation: player.rotation,
    })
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

    socket.to(player.roomKey).emit('player:media', {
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
    // Só dá para silenciar quem está na mesma sala.
    if (!target || target.roomKey !== player.roomKey || !target.micOn) return

    // Anti-spam: no máximo um mute a cada 400 ms por jogador.
    const now = Date.now()
    if (now - (socket.data.lastForceMuteAt ?? 0) < 400) return
    socket.data.lastForceMuteAt = now

    target.micOn = false

    // Toda a sala (inclusive quem pediu) atualiza o ícone de microfone do alvo.
    io.to(player.roomKey).emit('player:media', {
      id: target.id,
      micOn: target.micOn,
      camOn: target.camOn,
      screenOn: target.screenOn,
    })

    // Só o cliente do alvo precisa parar a faixa de áudio local.
    io.to(target.id).emit('player:force-mute', { by: player.name })

    // Deixa claro no chat por que o microfone do jogador desligou.
    io.to(player.roomKey).emit(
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
    // Jogador já saiu ou está em outra sala: não faz sentido sinalizar.
    if (!target || target.roomKey !== player.roomKey) return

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

    io.to(player.roomKey).emit('chat:message', {
      id: randomUUID(),
      playerId: player.id,
      name: player.name,
      color: player.color,
      text,
      ts: now,
    })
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
  console.log('  EchoCAV server')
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
