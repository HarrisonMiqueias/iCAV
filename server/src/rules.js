/**
 * ============================================================================
 *  iCAV — Regras e constantes compartilhadas do servidor
 * ============================================================================
 *  Aqui ficam apenas valores de jogo e funções puras (sanitização, resolução
 *  de sala etc.). O estado em si vive no schema do
 *  `OfficeRoom` (Colyseus) e os handlers no próprio room.
 * ============================================================================
 */

/** Metade do lado do piso (o piso tem 40x40, então vai de -20 a +20). */
export const FLOOR_HALF = 20

/** Nome máximo aceito (mesma regra do client). */
export const MAX_NAME_LENGTH = 18

/**
 * Salas fixas do app. Não há criação de salas: o cliente escolhe uma destas
 * e o servidor valida o identificador e a senha (quando houver).
 */
export const ROOMS = {
  itarget: { name: 'Itarget', password: '1t4rg3t' },
  convidados: { name: 'Convidados', password: null },
}

export const DEFAULT_ROOM = 'convidados'

/** Intervalo mínimo entre mensagens de chat de um mesmo jogador (anti-spam). */
export const CHAT_COOLDOWN_MS = 350

/** Intervalo mínimo entre acenos/chamadas de um mesmo jogador (anti-spam). */
export const WAVE_COOLDOWN_MS = 1500

/** Tempo em que o alvo fica caído após levar uma pancada (ms). */
export const KNOCK_DURATION_MS = 5000

/** Intervalo mínimo entre golpes de um mesmo jogador (anti-spam). */
export const HIT_COOLDOWN_MS = 800

/** Distância máxima para acertar outro jogador (com folga para latência). */
export const HIT_RANGE = 2.6

/** Tempo que o bolo deixado no chão permanece antes de sumir (ms). */
export const POOP_DURATION_MS = 20_000

/** Intervalo mínimo entre usos da tecla Y (anti-spam). */
export const POOP_COOLDOWN_MS = 1200

/**
 * Deslocamento do bolo em relação ao jogador. Como a câmera é isométrica fixa
 * em (+X, +Z), deixamos o bolo um pouco para o lado da câmera para ele aparecer
 * na frente do avatar em vez de ficar escondido atrás do corpo.
 */
export const POOP_OFFSET = 0.55

/**
 * Carência entre a queda da conexão e o anúncio de saída. O Colyseus mantém o
 * assento reservado durante esse intervalo; se o cliente reconectar, nada é
 * anunciado no chat.
 */
export const DISCONNECT_GRACE_SECONDS = 10

/** Paleta usada para diferenciar os avatares (tons quentes e suaves). */
export const PLAYER_COLORS = [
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
export const SPAWN_POINTS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i / 8) * Math.PI * 2
  return { x: Math.cos(angle) * 4, z: Math.sin(angle) * 4 }
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Garante que o valor enviado pelo cliente é um número válido e finito. */
export function safeNumber(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/** Normaliza o nome: remove caracteres de controle, espaços extras e limita. */
export function sanitizeName(rawName) {
  const cleaned = String(rawName ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH)

  return cleaned || 'Visitante'
}

/**
 * Resolve o identificador da sala escolhida. Aceita o id (`itarget`,
 * `convidados`) ou o nome de exibição normalizado (`Itarget`, `Convidados`).
 * Retorna null para qualquer sala que não exista (não há criação de salas).
 */
export function resolveRoom(rawRoom) {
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
export function roomPasswordOk(roomId, password) {
  const room = ROOMS[roomId]
  if (!room?.password) return true
  return String(password ?? '') === room.password
}

/** Id efêmero da página, usado para retomar o assento após uma reconexão. */
export function sanitizeClientId(raw) {
  if (typeof raw !== 'string') return ''
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
}

/** Id do assento (cadeira/sofá/banqueta) ou string vazia para "de pé". */
export function sanitizeSeatId(raw) {
  if (typeof raw !== 'string') return ''
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
}

/** Escolhe a primeira cor ainda não usada; se todas estiverem em uso, sorteia. */
export function pickColor(players) {
  const used = new Set(players.map((p) => p.color))
  const free = PLAYER_COLORS.find((color) => !used.has(color))
  if (free) return free
  return PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)]
}

/**
 * Escolhe o ponto de spawn mais distante dos jogadores já presentes na sala.
 * Assim evitamos que todo mundo nasça praticamente no mesmo lugar.
 */
export function pickSpawn(players) {
  const alive = players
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
