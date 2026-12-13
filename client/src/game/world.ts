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

/** Limite de caracteres do nome da sala (mesmo limite do servidor). */
export const MAX_ROOM_LENGTH = 24

/** Sala usada quando o campo fica vazio. */
export const DEFAULT_ROOM = 'Principal'

/**
 * Normaliza o nome da sala do mesmo jeito que o servidor: remove espaços
 * extras, limita o tamanho e usa "Principal" quando vazio. Assim " Sala 1 "
 * e "sala  1" caem na mesma sala (a comparação ignora maiúsculas).
 */
export function normalizeRoomName(value: string): string {
  const cleaned = value
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ROOM_LENGTH)
  return cleaned || DEFAULT_ROOM
}

/**
 * Zonas privadas (ampliadas: 11x11, antes 8x8).
 * - Sala de Reunião: canto noroeste (X/Z negativos).
 * - Área de Café: canto sudeste (X/Z positivos).
 */
export const ZONES: Zone[] = [
  {
    id: 'meeting',
    name: 'Sala de Reunião',
    color: '#bda5e8',
    accent: '#5f4494',
    x: -12.5,
    z: -12.5,
    width: 11,
    depth: 11,
  },
  {
    id: 'cafe',
    name: 'Área de Café',
    color: '#e8b585',
    accent: '#944c22',
    x: 12.5,
    z: 12.5,
    width: 11,
    depth: 11,
  },
]

/**
 * Paredes e obstáculos.
 *
 * A Sala de Reunião (centro -12.5, -12.5; 11x11) tem paredes nos quatro
 * lados, com uma porta (vão) de 2.2 unidades na parede leste (X = -7).
 * A Área de Café (centro 12.5, 12.5; 11x11) tem uma divisória baixa ao norte,
 * com vão central, além do balcão em L e dos móveis de estar.
 *
 * IMPORTANTE: estes mesmos objetos alimentam a renderização 3D E a colisão,
 * então o que você vê é exatamente o que bloqueia o personagem. Móveis
 * desenhados em `Decor.tsx` entram aqui com `visible: false` para colidir
 * sem serem renderizados duas vezes.
 */
export const WALLS: Wall[] = [
  // --- Sala de Reunião (centro -12.5, -12.5; 11x11) -----------------------
  // Parede norte
  { x: -12.5, z: -18, width: 11.2, depth: 0.2, height: 1.8, color: '#d3c2ee' },
  // Parede oeste
  { x: -18, z: -12.5, width: 0.2, depth: 11.2, height: 1.8, color: '#d3c2ee' },
  // Parede sul
  { x: -12.5, z: -7, width: 11.2, depth: 0.2, height: 1.8, color: '#d3c2ee' },
  // Parede leste - trecho superior (porta central de 2.2)
  { x: -7, z: -15.85, width: 0.2, depth: 4.5, height: 1.8, color: '#d3c2ee' },
  // Parede leste - trecho inferior (depois da porta)
  { x: -7, z: -9.15, width: 0.2, depth: 4.5, height: 1.8, color: '#d3c2ee' },
  // Mesa de reunião (colisão; visual em Decor.tsx)
  { x: -12.5, z: -12.5, width: 5.4, depth: 2.5, height: 0.86, visible: false },
  // Aparador lateral (credenza)
  { x: -17.5, z: -12.5, width: 0.62, depth: 3.5, height: 1.0, visible: false },

  // --- Área de Café (centro 12.5, 12.5; 11x11) ---------------------------
  // Divisória norte - trecho esquerdo
  { x: 8.9, z: 7, width: 3.8, depth: 0.2, height: 1.05, color: '#dcbc92' },
  // Divisória norte - trecho direito (vão central de 3.4 unidades)
  { x: 16.1, z: 7, width: 3.8, depth: 0.2, height: 1.05, color: '#dcbc92' },

  // --- Móveis do café (colisão; visual em Decor.tsx) ----------------------
  // Balcão principal (ilha)
  { x: 12.5, z: 9.4, width: 7.0, depth: 1.0, height: 0.95, visible: false },
  // Balcão em L (perpendicular, encostado no balcão principal)
  { x: 16.0, z: 12.05, width: 0.9, depth: 4.3, height: 0.95, visible: false },
  // Geladeira / frigobar
  { x: 17.4, z: 8.2, width: 0.9, depth: 0.9, height: 1.75, visible: false },
  // Sofá do cantinho de estar
  { x: 17.0, z: 16.3, width: 1.1, depth: 2.8, height: 0.85, visible: false },
  // Mesinha de centro (girada 90°: 0,9 de largura por 1,7 de profundidade)
  { x: 14.6, z: 16.3, width: 0.9, depth: 1.7, height: 0.46, visible: false },
  // Bebedouro
  { x: 8.2, z: 17.3, width: 0.65, depth: 0.65, height: 1.45, visible: false },
  // Mesa alta com banquetas
  { x: 9.6, z: 14.5, width: 1.3, depth: 1.3, height: 0.95, visible: false },
  // Aparador de snacks
  { x: 10.7, z: 17.5, width: 2.4, depth: 0.5, height: 0.9, visible: false },

  // --- Escritório aberto (canto nordeste) --------------------------------
  // Três estações de trabalho
  { x: 9.6, z: -15.0, width: 2.2, depth: 1.1, height: 0.78, visible: false },
  { x: 13.0, z: -15.0, width: 2.2, depth: 1.1, height: 0.78, visible: false },
  { x: 16.4, z: -15.0, width: 2.2, depth: 1.1, height: 0.78, visible: false },
  // Armário alto com impressora em cima
  { x: 17.8, z: -9.5, width: 0.6, depth: 3.0, height: 1.2, visible: false },

  // --- Lounge / leitura (canto sudoeste) ---------------------------------
  // Estante de livros
  { x: -17.7, z: 12.0, width: 0.6, depth: 3.4, height: 1.9, visible: false },
  // Sofá
  { x: -13.0, z: 16.8, width: 3.2, depth: 1.0, height: 0.85, visible: false },
  // Mesinha de centro
  { x: -13.0, z: 15.0, width: 1.7, depth: 1.0, height: 0.42, visible: false },
  // Poltrona
  { x: -9.5, z: 15.8, width: 0.95, depth: 0.95, height: 0.85, visible: false },
  // Luminária de pé
  { x: -16.5, z: 16.5, width: 0.35, depth: 0.35, height: 1.7, visible: false },

  // --- Vasos de planta (apenas colisão; o visual está em Decor.tsx) -------
  { x: 18.7, z: -18.7, width: 0.7, depth: 0.7, height: 1.2, visible: false },
  { x: 18.7, z: 18.7, width: 0.7, depth: 0.7, height: 1.2, visible: false },
  { x: -18.7, z: 18.7, width: 0.7, depth: 0.7, height: 1.2, visible: false },
  { x: -18.7, z: -18.7, width: 0.7, depth: 0.7, height: 1.2, visible: false },
  // Planta interna da sala de reunião
  { x: -17.1, z: -17.1, width: 0.7, depth: 0.7, height: 1.2, visible: false },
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
