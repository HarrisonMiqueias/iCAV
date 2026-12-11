import { create } from 'zustand'

/**
 * ============================================================================
 *  Store de mídia (WebRTC)
 * ============================================================================
 *  Separado do store do jogo porque os objetos `MediaStream` não são
 *  serializáveis e mudam com frequência (novas tracks, fim de chamada etc.).
 * ============================================================================
 */
interface MediaStore {
  /** Stream local (mic + câmera) usado no preview do próprio usuário. */
  localStream: MediaStream | null
  /** Stream de compartilhamento de tela do próprio usuário (se ativo). */
  screenStream: MediaStream | null
  /** Streams remotos indexados pelo id do jogador. */
  remoteStreams: Record<string, MediaStream>
  /** Erros de permissão/dispositivo, exibidos em um toast. */
  error: string | null
  /** true quando o navegador bloqueou o áudio e precisa de um clique. */
  audioBlocked: boolean
  /** Volume aplicado ao áudio de todos os outros jogadores (0 a 1). */
  remoteVolume: number
  /** Volumes individuais por id de jogador (0 a 1). Ausente = 100%. */
  playerVolumes: Record<string, number>
  /** Volumes persistidos por nome normalizado (0 a 1). Ausente = 100%. */
  playerVolumesByName: Record<string, number>
  /** Supressão de ruído/eco do microfone local (padrão: ligada). */
  noiseSuppression: boolean

  setLocalStream: (stream: MediaStream | null) => void
  setScreenStream: (stream: MediaStream | null) => void
  setRemoteStream: (id: string, stream: MediaStream | null) => void
  removeRemoteStream: (id: string) => void
  setError: (error: string | null) => void
  setAudioBlocked: (blocked: boolean) => void
  setRemoteVolume: (volume: number) => void
  setPlayerVolume: (id: string, name: string, volume: number) => void
  setNoiseSuppression: (enabled: boolean) => void
}

const REMOTE_VOLUME_KEY = 'echocav:remote-volume'
const PLAYER_VOLUMES_KEY = 'echocav:player-volumes'
const NOISE_SUPPRESSION_KEY = 'echocav:noise-suppression'

/**
 * Normaliza o nome usado como chave de persistência.
 *
 * O id do socket muda a cada entrada/reconexão, então o volume individual é
 * salvo pelo nome (sem diferenciar maiúsculas nem espaços extras). Jogadores
 * com o mesmo nome compartilham o mesmo volume salvo.
 */
export function normalizePlayerName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * Resolve o volume individual de um jogador.
 *
 * Prioriza o valor da sessão atual (id do socket) e, se ainda não houver,
 * usa o volume persistido pelo nome. Sem nenhum dos dois, retorna 100%.
 */
export function resolvePlayerVolume(
  volumesById: Record<string, number>,
  volumesByName: Record<string, number>,
  id: string,
  name: string | undefined
): number {
  const direct = volumesById[id]
  if (direct !== undefined) return direct
  if (!name) return 1
  return volumesByName[normalizePlayerName(name)] ?? 1
}

/** Lê o volume salvo, limitado à faixa válida de `HTMLMediaElement.volume`. */
function readStoredVolume(): number {
  if (typeof localStorage === 'undefined') return 1
  try {
    const stored = localStorage.getItem(REMOTE_VOLUME_KEY)
    if (stored === null) return 1
    const value = Number(stored)
    if (!Number.isFinite(value)) return 1
    return Math.min(1, Math.max(0, value))
  } catch {
    // Storage bloqueado (modo privado/configurações): usa o padrão.
    return 1
  }
}

/** Lê a preferência de supressão de ruído (ligada por padrão). */
function readStoredNoiseSuppression(): boolean {
  if (typeof localStorage === 'undefined') return true
  try {
    return localStorage.getItem(NOISE_SUPPRESSION_KEY) !== 'false'
  } catch {
    return true
  }
}

/** Salva uma preferência sem quebrar quando o storage está bloqueado. */
function persist(key: string, value: string) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(key, value)
  } catch {
    /* modo privado: a preferência vale só para esta sessão */
  }
}

/** Lê os volumes individuais persistidos, descartando valores inválidos. */
function readStoredPlayerVolumes(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(PLAYER_VOLUMES_KEY)
    if (!raw) return {}

    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}

    const volumes: Record<string, number> = {}
    for (const [name, value] of Object.entries(parsed as Record<string, unknown>)) {
      const numeric = Number(value)
      if (!Number.isFinite(numeric)) continue
      volumes[normalizePlayerName(name)] = Math.min(1, Math.max(0, numeric))
    }
    return volumes
  } catch {
    return {}
  }
}

export const useMediaStore = create<MediaStore>((set, get) => ({
  localStream: null,
  screenStream: null,
  remoteStreams: {},
  error: null,
  audioBlocked: false,
  remoteVolume: readStoredVolume(),
  playerVolumes: {},
  playerVolumesByName: readStoredPlayerVolumes(),
  noiseSuppression: readStoredNoiseSuppression(),

  setLocalStream: (localStream) => set({ localStream }),

  setScreenStream: (screenStream) => set({ screenStream }),

  setRemoteStream: (id, stream) =>
    set((state) => {
      if (stream === null) {
        if (!(id in state.remoteStreams)) return {}
        const remoteStreams = { ...state.remoteStreams }
        delete remoteStreams[id]
        return { remoteStreams }
      }

      if (state.remoteStreams[id] === stream) return {}
      return { remoteStreams: { ...state.remoteStreams, [id]: stream } }
    }),

  removeRemoteStream: (id) =>
    set((state) => {
      if (!(id in state.remoteStreams)) return {}
      const remoteStreams = { ...state.remoteStreams }
      delete remoteStreams[id]
      return { remoteStreams }
    }),

  setError: (error) => set({ error }),
  setAudioBlocked: (audioBlocked) => set({ audioBlocked }),

  setRemoteVolume: (volume) => {
    const clamped = Math.min(1, Math.max(0, volume))
    persist(REMOTE_VOLUME_KEY, String(clamped))
    set({ remoteVolume: clamped })
  },

  setPlayerVolume: (id, name, volume) => {
    const clamped = Math.min(1, Math.max(0, volume))
    const key = normalizePlayerName(name)

    // 100% é o padrão: não vale a pena guardar. Remover a entrada também
    // garante que um valor antigo (ex.: 40%) não volte em outra sessão.
    const volumesByName = { ...get().playerVolumesByName }
    if (clamped >= 1) {
      delete volumesByName[key]
    } else {
      volumesByName[key] = clamped
    }
    persist(PLAYER_VOLUMES_KEY, JSON.stringify(volumesByName))

    set((state) => {
      const volumesById = { ...state.playerVolumes }
      if (clamped >= 1) {
        delete volumesById[id]
      } else {
        volumesById[id] = clamped
      }
      return { playerVolumes: volumesById, playerVolumesByName: volumesByName }
    })
  },

  setNoiseSuppression: (noiseSuppression) => {
    persist(NOISE_SUPPRESSION_KEY, String(noiseSuppression))
    set({ noiseSuppression })
  },
}))
