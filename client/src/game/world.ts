import type { Wall, Zone } from '../types'

/**
 * ============================================================================
 *  "Mapa" do escritório
 * ============================================================================
 *  O piso é um quadrado de 20x20 unidades centrado na origem, indo de
 *  -10 a +10 em X e Z. Todas as medidas abaixo estão nessas unidades.
 * ============================================================================
 */

export const FLOOR_SIZE = 20
export const FLOOR_HALF = FLOOR_SIZE / 2

/** Raio de colisão do avatar (aprox. metade da largura dos ombros). */
export const PLAYER_RADIUS = 0.38

/** Velocidade em unidades por segundo. */
export const PLAYER_SPEED = 4.2

/**
 * Escala visual do avatar. O modelo base tem ~1.5 unidade de altura; 1.3
 * deixa o personagem mais legível na câmera isométrica sem cobrir o cenário.
 * A etiqueta de nome (filha do mesmo grupo) acompanha a escala.
 */
export const PLAYER_SCALE = 1.3

/** Distância máxima (em unidades) para considerar dois jogadores "próximos". */
export const PROXIMITY_RADIUS = 2.6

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
    x: -5.5,
    z: -5.5,
    width: 6,
    depth: 6,
  },
  {
    id: 'cafe',
    name: 'Área de Café',
    color: '#e8b585',
    accent: '#944c22',
    x: 5.5,
    z: 5.5,
    width: 6,
    depth: 6,
  },
]

/**
 * Paredes e obstáculos.
 *
 * A Sala de Reunião tem paredes nos quatro lados, com uma porta (vão) na
 * parede leste (X = -2.5, entre Z = -6.2 e Z = -5.0).
 * A Área de Café tem uma divisória baixa ao norte, com vão central, além de
 * um balcão.
 *
 * IMPORTANTE: estes mesmos objetos alimentam a renderização 3D E a colisão,
 * então o que você vê é exatamente o que bloqueia o personagem.
 */
export const WALLS: Wall[] = [
  // --- Sala de Reunião -----------------------------------------------------
  // Parede norte
  { x: -5.5, z: -8.5, width: 6.2, depth: 0.2, height: 1.6, color: '#d3c2ee' },
  // Parede oeste
  { x: -8.5, z: -5.5, width: 0.2, depth: 6.2, height: 1.6, color: '#d3c2ee' },
  // Parede sul
  { x: -5.5, z: -2.5, width: 6.2, depth: 0.2, height: 1.6, color: '#d3c2ee' },
  // Parede leste - trecho superior (antes da porta)
  { x: -2.5, z: -7.4, width: 0.2, depth: 2.2, height: 1.6, color: '#d3c2ee' },
  // Parede leste - trecho inferior (depois da porta, encosta na parede sul)
  { x: -2.5, z: -3.7, width: 0.2, depth: 2.4, height: 1.6, color: '#d3c2ee' },

  // --- Área de Café --------------------------------------------------------
  // Divisória norte - trecho esquerdo
  { x: 3.45, z: 2.5, width: 1.9, depth: 0.2, height: 1.1, color: '#dcbc92' },
  // Divisória norte - trecho direito (vão central de 2.2 unidades)
  { x: 7.55, z: 2.5, width: 1.9, depth: 0.2, height: 1.1, color: '#dcbc92' },
  // Balcão do café
  { x: 5.5, z: 4.2, width: 2.6, depth: 0.7, height: 0.95, color: '#bd8a58' },

  // --- Vasos de planta (apenas colisão; o visual está em Decor.tsx) -------
  { x: 9.35, z: -9.35, width: 0.7, depth: 0.7, height: 1.2, visible: false },
  { x: 9.35, z: 9.35, width: 0.7, depth: 0.7, height: 1.2, visible: false },
  { x: -9.35, z: 9.35, width: 0.7, depth: 0.7, height: 1.2, visible: false },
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
