/**
 * Tipos compartilhados entre UI (React) e cena 3D (React Three Fiber).
 */

/** Gênero do avatar escolhido na tela de entrada. */
export type Gender = 'male' | 'female'

/** Estado de um jogador, exatamente como trafega pelo Socket.io. */
export interface PlayerState {
  id: string
  name: string
  color: string
  /** Aparência do avatar (masculino/feminino). */
  gender: Gender
  /** Posição no eixo X do mundo (o piso vai de -20 a +20). */
  x: number
  /** Posição no eixo Z do mundo (o piso vai de -20 a +20). */
  z: number
  /** Rotação em radianos no eixo Y (0 = olhando para +Z). */
  rotation: number
  micOn: boolean
  camOn: boolean
  /** true enquanto o jogador compartilha a tela (só para quem está perto). */
  screenOn: boolean
  /** Assento ocupado pelo jogador (null/ausente quando está de pé). */
  seatId?: string | null
  /** true enquanto o avatar está acenando (estado local, não persistido). */
  waving?: boolean
  /** true por um instante durante o golpe de quem apertou G. */
  punching?: boolean
  /** true por um instante enquanto o avatar está agachado (tecla Y). */
  pooping?: boolean
  /** true enquanto o avatar está caído no chão após uma pancada. */
  knocked?: boolean
  /** Tempo restante caído (ms), enviado pelo servidor no init/join. */
  knockedMs?: number
}

/** Bolo deixado no chão após usar a tecla Y (some depois de 20s). */
export interface Poop {
  id: string
  x: number
  z: number
  expiresAt: number
  by?: string
}

/** Mensagem exibida no chat lateral. */
export interface ChatMessage {
  id: string
  /** true para mensagens automáticas ("Fulano entrou na sala"). */
  system?: boolean
  playerId?: string
  name: string
  color?: string
  text: string
  ts: number
}

/** Motivo pelo qual dois jogadores estão "conectados". */
export type ConnectionReason = 'near' | 'zone'

/** Uma conexão de proximidade exibida na UI. */
export interface Connection {
  id: string
  name: string
  reason: ConnectionReason
  /** Texto auxiliar: distância ("1,8 m") ou nome da zona. */
  detail: string
}

/** Zona privada demarcada no piso. */
export interface Zone {
  id: string
  name: string
  /** Cor principal (usada no piso e no anel). */
  color: string
  /** Cor clara para bordas/labels. */
  accent: string
  x: number
  z: number
  width: number
  depth: number
}

/** Parede/obstáculo com colisão AABB. */
export interface Wall {
  x: number
  z: number
  width: number
  depth: number
  height: number
  color?: string
  /**
   * Defina false para usar o volume apenas como colisor (ex.: vasos de
   * planta, que têm geometria própria em `Decor.tsx`).
   */
  visible?: boolean
}
