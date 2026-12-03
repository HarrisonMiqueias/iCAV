import type { Wall, Zone } from '../types'

/**
 * ============================================================================
 *  "Mapa" do escritório
 * ============================================================================
 *  O piso é um quadrado de 40x40 unidades centrado na origem, indo de
 *  -20 a +20 em X e Z (o dobro do tamanho original). Todas as medidas abaixo
 *  estão nessas unidades.
 * ============================================================================
 */

export const FLOOR_SIZE = 40
export const FLOOR_HALF = FLOOR_SIZE / 2

/** Raio de colisão do avatar (aprox. metade da largura dos ombros). */
export const PLAYER_RADIUS = 0.42

/** Velocidade em unidades por segundo (ajustada ao mapa maior). */
export const PLAYER_SPEED = 6.5

/**
 * Escala visual do avatar. O modelo base tem ~1.5 unidade de altura; com o
 * mapa maior, 1.75 mantém o personagem legível mesmo com a câmera afastada.
 * A etiqueta de nome (filha do mesmo grupo) acompanha a escala.
 */
export const PLAYER_SCALE = 1.75

/** Distância máxima (em unidades) para considerar dois jogadores "próximos". */
export const PROXIMITY_RADIUS = 3.0

/** Limite de caracteres do nome (mesmo limite do servidor). */
export const MAX_NAME_LENGTH = 18

/**
 * Zonas privadas.
 * - Sala de Reunião: canto noroeste (X/Z negativos).
 * - Área de Café: canto sudeste (X/Z positivos).
 */
export const ZONES: Zone[] = [
  {
    id: 'meeting',
    name: 'Sala de Reunião',
    color: '#bda5e8',
    accent: '#5f4494',
    x: -11,
    z: -11,
    width: 8,
    depth: 8,
  },
  {
    id: 'cafe',
    name: 'Área de Café',
    color: '#e8b585',
    accent: '#944c22',
    x: 11,
    z: 11,
    width: 8,
    depth: 8,
  },
]

/**
 * Paredes e obstáculos.
 *
 * A Sala de Reunião tem paredes nos quatro lados, com uma porta (vão) na
 * parede leste (X = -7, entre Z = -11.7 e Z = -10.3).
 * A Área de Café tem uma divisória baixa ao norte, com vão central, além de
 * um balcão.
 *
 * IMPORTANTE: estes mesmos objetos alimentam a renderização 3D E a colisão,
 * então o que você vê é exatamente o que bloqueia o personagem.
 */
export const WALLS: Wall[] = [
  // --- Sala de Reunião (centro -11, -11; 8x8) ------------------------------
  // Parede norte
  { x: -11, z: -15, width: 8.2, depth: 0.2, height: 1.6, color: '#d3c2ee' },
  // Parede oeste
  { x: -15, z: -11, width: 0.2, depth: 8.2, height: 1.6, color: '#d3c2ee' },
  // Parede sul
  { x: -11, z: -7, width: 8.2, depth: 0.2, height: 1.6, color: '#d3c2ee' },
  // Parede leste - trecho superior (antes da porta, vão central de 1.4)
  { x: -7, z: -13.35, width: 0.2, depth: 3.3, height: 1.6, color: '#d3c2ee' },
  // Parede leste - trecho inferior (depois da porta, encosta na parede sul)
  { x: -7, z: -8.65, width: 0.2, depth: 3.3, height: 1.6, color: '#d3c2ee' },

  // --- Área de Café (centro 11, 11; 8x8) -----------------------------------
  // Divisória norte - trecho esquerdo
  { x: 8.35, z: 7, width: 2.7, depth: 0.2, height: 1.1, color: '#dcbc92' },
  // Divisória norte - trecho direito (vão central de 2.6 unidades)
  { x: 13.65, z: 7, width: 2.7, depth: 0.2, height: 1.1, color: '#dcbc92' },
  // Balcão do café
  { x: 11, z: 9.7, width: 3.4, depth: 0.8, height: 0.95, color: '#bd8a58' },

  // --- Vasos de planta (apenas colisão; o visual está em Decor.tsx) -------
  { x: 18.7, z: -18.7, width: 0.7, depth: 0.7, height: 1.2, visible: false },
  { x: 18.7, z: 18.7, width: 0.7, depth: 0.7, height: 1.2, visible: false },
  { x: -18.7, z: 18.7, width: 0.7, depth: 0.7, height: 1.2, visible: false },
]

/**
 * Retorna a zona que contém o ponto (x, z), ou null se estiver na área aberta.
 * Usado tanto pela proximidade quanto pela UI.
 */
export function zoneAt(x: number, z: number): Zone | null {
  for (const zone of ZONES) {
    const halfW = zone.width / 2
    const halfD = zone.depth / 2
    if (
      x >= zone.x - halfW &&
      x <= zone.x + halfW &&
      z >= zone.z - halfD &&
      z <= zone.z + halfD
    ) {
      return zone
    }
  }
  return null
}

/** Cores do piso e da grade, centralizadas para facilitar o ajuste visual. */
export const COLORS = {
  // Paleta "dia claro": madeira mais encorpada, grade areia e céu quente.
  floor: '#dcc09a',
  floorEdge: '#b8935f',
  gridMajor: '#c3a074',
  gridMinor: '#d3b489',
  background: '#e6c39c',
  connected: '#0f9f6e',
  connectedSoft: '#34d399',
}
