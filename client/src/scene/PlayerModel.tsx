import { useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { Gender } from '../types'

interface PlayerModelProps {
  /** Cor base do avatar (vem do servidor). */
  color: string
  /**
   * Velocidade normalizada (0 a 1) atualizada pelo componente pai.
   * Usada para animar braços/pernas sem re-renderizar o React.
   */
  speedRef: MutableRefObject<number>
  /**
   * Semente estável para sortear a roupa (usamos o id do jogador). Assim
   * todos os clientes mostram o mesmo visual para a mesma pessoa.
   */
  seed?: string
  /** Aparência do avatar (masculino/feminino). */
  gender?: Gender
  /** true enquanto o avatar está sentado em uma cadeira/sofá/banqueta. */
  seated?: boolean
  /** true enquanto o avatar está acenando para chamar alguém. */
  waving?: boolean
  /** true por um instante durante o golpe de quem apertou G. */
  punching?: boolean
  /** true por um instante enquanto o avatar está agachado (tecla Y). */
  pooping?: boolean
  /** true enquanto o avatar está caído no chão após uma pancada. */
  knocked?: boolean
}

/** Estilos de camisa disponíveis. */
const SHIRT_STYLES = ['social', 'tee', 'hoodie'] as const
type ShirtStyle = (typeof SHIRT_STYLES)[number]

/** Cores neutras que variam entre os jogadores. */
const PANTS_COLORS = ['#46506b', '#3d3b3a', '#8a7757', '#5b4536'] as const
const SHOE_COLORS = ['#37312d', '#e8e4da', '#6b4a33'] as const
const TIE_COLORS = ['#7f1d2b', '#1f3a5f', '#2f5d46', '#3c2f2a'] as const
const HAIR_COLORS = ['#2c211b', '#151312', '#5a3b26', '#7a4a2b', '#a9713d'] as const
const MALE_HAIR_STYLES = ['short', 'side', 'spiky'] as const
const FEMALE_HAIR_STYLES = ['long', 'bob', 'ponytail'] as const

type HairStyle =
  | (typeof MALE_HAIR_STYLES)[number]
  | (typeof FEMALE_HAIR_STYLES)[number]

/** Peças fixas do visual (compartilhadas por todas as variações). */
const OUTFIT = {
  sole: '#d8cdbb',
  collar: '#f3ead8',
  belt: '#4a3a2b',
  buckle: '#c9a24a',
}

interface HairBlockProps {
  args: [number, number, number]
  position: [number, number, number]
  color: string
  radius?: number
  rotation?: [number, number, number]
  castShadow?: boolean
}

/** Bloco de cabelo arredondado: mantém o estilo low-poly em todas as peças. */
function HairBlock({
  args,
  position,
  color,
  radius = 0.05,
  rotation,
  castShadow = false,
}: HairBlockProps) {
  return (
    <RoundedBox
      args={args}
      radius={radius}
      smoothness={4}
      position={position}
      rotation={rotation}
      castShadow={castShadow}
    >
      <meshStandardMaterial color={color} roughness={0.62} />
    </RoundedBox>
  )
}

/**
 * Hash FNV-1a simples: transforma o id do jogador em um número estável.
 * É determinístico, então o mesmo jogador recebe sempre a mesma roupa.
 */
function hashString(value: string) {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/**
 * ============================================================================
 *  Avatar arredondado com variações de roupa
 * ============================================================================
 *  Usa `RoundedBox` para suavizar os cantos e olhos esféricos, mantendo o
 *  estilo low-poly/isométrico. Cada jogador recebe um conjunto determinístico
 *  de camisa, calça, sapato e (quando faz sentido) gravata.
 *  O modelo olha para +Z quando rotation.y = 0.
 *
 *  A animação de caminhada lê `speedRef` dentro do useFrame: nenhum estado
 *  React é alterado a 60 FPS.
 * ============================================================================
 */
export function PlayerModel({
  color,
  speedRef,
  seed,
  gender = 'male',
  seated = false,
  waving = false,
  punching = false,
  pooping = false,
  knocked = false,
}: PlayerModelProps) {
  // Referências das partes animadas
  const bodyRef = useRef<THREE.Group>(null!)
  const leftArmRef = useRef<THREE.Group>(null!)
  const rightArmRef = useRef<THREE.Group>(null!)
  const leftLegRef = useRef<THREE.Group>(null!)
  const rightLegRef = useRef<THREE.Group>(null!)
  const leftKneeRef = useRef<THREE.Group>(null!)
  const rightKneeRef = useRef<THREE.Group>(null!)

  // Fase/amplitude da caminhada e transição para a pose sentada
  const phase = useRef(0)
  const amplitude = useRef(0)
  const sitAmount = useRef(0)
  const waveAmount = useRef(0)
  const punchAmount = useRef(0)
  const crouchAmount = useRef(0)
  const knockAmount = useRef(0)

  // Proporções: o avatar feminino é um pouco mais estreito (ombros, tronco e
  // pernas). A altura é a mesma para não mudar a leitura do mundo isométrico.
  const female = gender === 'female'
  const legX = female ? 0.14 : 0.15
  const legW = female ? 0.17 : 0.19
  const torsoW = female ? 0.5 : 0.56
  const torsoD = female ? 0.32 : 0.34
  const shoulderX = female ? 0.345 : 0.375
  /** Metade da profundidade do tronco: usada para apoiar detalhes na frente. */
  const front = torsoD / 2

  // Cores derivadas: cabeça mais clara, membros mais escuros.
  const palette = useMemo(() => {
    const base = new THREE.Color(color)
    const light = base.clone().offsetHSL(0, -0.04, 0.12)
    const dark = base.clone().offsetHSL(0, 0.03, -0.1)
    return {
      base: `#${base.getHexString()}`,
      light: `#${light.getHexString()}`,
      dark: `#${dark.getHexString()}`,
    }
  }, [color])

  /**
   * Sorteio da roupa. Cada peça usa um trecho diferente do hash para as
   * combinações não ficarem "amarradas" (ex.: sempre a mesma calça).
   */
  const outfit = useMemo(() => {
    const hash = hashString(seed || color)
    const hairStyles = female ? FEMALE_HAIR_STYLES : MALE_HAIR_STYLES
    return {
      shirt: SHIRT_STYLES[hash % SHIRT_STYLES.length],
      pants: PANTS_COLORS[(hash >>> 3) % PANTS_COLORS.length],
      shoe: SHOE_COLORS[(hash >>> 6) % SHOE_COLORS.length],
      tie: TIE_COLORS[(hash >>> 9) % TIE_COLORS.length],
      hair: HAIR_COLORS[(hash >>> 12) % HAIR_COLORS.length],
      hairStyle: hairStyles[(hash >>> 15) % hairStyles.length] as HairStyle,
    }
  }, [seed, color, female])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const speed = speedRef.current

    // Amplitude suavizada (para de andar sem "cortar" o movimento)
    const targetAmplitude = speed > 0.06 ? 1 : 0
    amplitude.current +=
      (targetAmplitude - amplitude.current) * Math.min(1, dt * 12)

    phase.current += dt * (5 + speed * 10)

    // Transição suave entre andar/parado e sentado.
    sitAmount.current +=
      ((seated ? 1 : 0) - sitAmount.current) * Math.min(1, dt * 12)
    const sit = sitAmount.current
    const stand = 1 - sit

    // Transição suave do aceno.
    waveAmount.current +=
      ((waving ? 1 : 0) - waveAmount.current) * Math.min(1, dt * 12)
    const wave = waveAmount.current

    // Transição suave da queda (cai de costas e se levanta depois).
    knockAmount.current +=
      ((knocked ? 1 : 0) - knockAmount.current) * Math.min(1, dt * 9)
    const knock = knockAmount.current

    // Gesto rápido de soco: sobe rápido e volta suave.
    punchAmount.current +=
      ((punching ? 1 : 0) - punchAmount.current) *
      Math.min(1, dt * (punching ? 34 : 14))
    const punch = punchAmount.current

    // Agachamento (tecla Y): desce o quadril e dobra os joelhos.
    crouchAmount.current +=
      ((pooping ? 1 : 0) - crouchAmount.current) *
      Math.min(1, dt * (pooping ? 16 : 10))
    const crouch = crouchAmount.current

    const swing = Math.sin(phase.current) * 0.62 * amplitude.current

    // Braços e pernas alternados (sentado: coxas para frente e joelhos dobrados;
    // acenando: braço direito levantado balançando; socando: braço direito à
    // frente; agachado: joelhos dobrados; caído: membros relaxados).
    if (leftArmRef.current) {
      leftArmRef.current.rotation.x =
        (swing * stand - 0.35 * sit) * (1 - wave) - 0.45 * crouch * stand
      leftArmRef.current.rotation.z = -0.45 * knock
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x =
        (-swing * stand - 0.35 * sit) * (1 - wave) * (1 - punch) -
        1.95 * punch -
        0.45 * crouch * stand
      rightArmRef.current.rotation.z =
        wave * (2.35 + Math.sin(state.clock.elapsedTime * 13) * 0.38) +
        0.45 * knock -
        0.12 * punch
    }
    if (leftLegRef.current) {
      leftLegRef.current.rotation.x =
        -swing * stand - (Math.PI / 2) * sit - 1.05 * crouch * stand
    }
    if (rightLegRef.current) {
      rightLegRef.current.rotation.x =
        swing * stand - (Math.PI / 2) * sit - 1.05 * crouch * stand
    }
    if (leftKneeRef.current) {
      leftKneeRef.current.rotation.x = (Math.PI / 2) * sit + 1.95 * crouch * stand
    }
    if (rightKneeRef.current) {
      rightKneeRef.current.rotation.x = (Math.PI / 2) * sit + 1.95 * crouch * stand
    }

    if (bodyRef.current) {
      // Pequeno "quique" ao caminhar
      const bob =
        Math.abs(Math.sin(phase.current)) * 0.035 * amplitude.current * stand
      bodyRef.current.position.y = bob + knock * 0.27 - crouch * 0.2
      bodyRef.current.rotation.x =
        -knock * (Math.PI / 2) + punch * 0.14 + crouch * 0.3

      // Respiração sutil quando parado
      const breathing =
        1 + Math.sin(state.clock.elapsedTime * 1.8) * 0.006 * (1 - amplitude.current)
      bodyRef.current.scale.y = breathing
    }
  })

  /** Monta um braço (manga comprida ou curta, conforme o estilo). */
  const renderArm = (ref: MutableRefObject<THREE.Group>, side: number) => {
    const shortSleeve = outfit.shirt === 'tee'

    return (
      <group ref={ref} position={[side * shoulderX, 1, 0]}>
        {shortSleeve ? (
          <>
            {/* Manga curta: cápsula dá um ombro/braço arredondado */}
            <mesh position={[0, -0.085, 0]} scale={[1, 1, 1.2]} castShadow>
              <capsuleGeometry args={[0.083, 0.004, 6, 16]} />
              <meshStandardMaterial color={palette.base} roughness={0.68} />
            </mesh>

            {/* Antebraço (pele/parte de baixo) */}
            <mesh position={[0, -0.27, 0]} scale={[1, 1, 1.3]} castShadow>
              <capsuleGeometry args={[0.065, 0.09, 6, 16]} />
              <meshStandardMaterial color={palette.dark} roughness={0.75} />
            </mesh>
          </>
        ) : (
          <>
            {/* Manga comprida: cápsula acompanha o braço sem cantos retos */}
            <mesh position={[0, -0.17, 0]} scale={[1, 1, 1.33]} castShadow>
              <capsuleGeometry args={[0.075, 0.19, 6, 16]} />
              <meshStandardMaterial color={palette.base} roughness={0.68} />
            </mesh>

            {/* Punho: claro na camisa social, escuro no moletom */}
            <mesh
              position={[0, -0.345, 0]}
              scale={[0.08, 1, 0.105]}
              castShadow
            >
              <cylinderGeometry args={[1, 1, 0.05, 20]} />
              <meshStandardMaterial
                color={outfit.shirt === 'social' ? OUTFIT.collar : palette.dark}
                roughness={0.6}
              />
            </mesh>
          </>
        )}

        {/* Mão (esfera, acompanha o pivô do braço) */}
        <mesh position={[0, -0.385, 0]} scale={[0.92, 0.86, 0.92]} castShadow>
          <sphereGeometry args={[0.082, 16, 16]} />
          <meshStandardMaterial color={palette.dark} roughness={0.75} />
        </mesh>
      </group>
    )
  }

  return (
    <group ref={bodyRef} name="avatar">
      {/* ---------------------------------------------------------------- */}
      {/* Pernas (pivôs nos quadris)                                        */}
      {/* ---------------------------------------------------------------- */}
      <group ref={leftLegRef} position={[-legX, 0.5, 0]}>
        {/* Coxa */}
        <RoundedBox
          args={[legW, 0.25, 0.24]}
          radius={0.08}
          smoothness={4}
          position={[0, -0.125, 0]}
          castShadow
        >
          <meshStandardMaterial color={outfit.pants} roughness={0.78} />
        </RoundedBox>

        {/* Joelho: canela + sapato acompanham o pivô do joelho */}
        <group ref={leftKneeRef} position={[0, -0.25, 0]}>
          <RoundedBox
            args={[legW, 0.25, 0.24]}
            radius={0.08}
            smoothness={4}
            position={[0, -0.125, 0]}
            castShadow
          >
            <meshStandardMaterial color={outfit.pants} roughness={0.78} />
          </RoundedBox>
          <RoundedBox
            args={[0.21, 0.1, 0.3]}
            radius={0.045}
            smoothness={3}
            position={[0, -0.202, 0.025]}
            castShadow
          >
            <meshStandardMaterial color={outfit.shoe} roughness={0.62} />
          </RoundedBox>
          <mesh
            position={[0, -0.237, 0.025]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[1.57, 1, 0.25]}
            castShadow
          >
            <capsuleGeometry args={[0.07, 0.17, 6, 20]} />
            <meshStandardMaterial color={OUTFIT.sole} roughness={0.8} />
          </mesh>
        </group>
      </group>

      <group ref={rightLegRef} position={[legX, 0.5, 0]}>
        {/* Coxa */}
        <RoundedBox
          args={[legW, 0.25, 0.24]}
          radius={0.08}
          smoothness={4}
          position={[0, -0.125, 0]}
          castShadow
        >
          <meshStandardMaterial color={outfit.pants} roughness={0.78} />
        </RoundedBox>

        {/* Joelho: canela + sapato acompanham o pivô do joelho */}
        <group ref={rightKneeRef} position={[0, -0.25, 0]}>
          <RoundedBox
            args={[legW, 0.25, 0.24]}
            radius={0.08}
            smoothness={4}
            position={[0, -0.125, 0]}
            castShadow
          >
            <meshStandardMaterial color={outfit.pants} roughness={0.78} />
          </RoundedBox>
          <RoundedBox
            args={[0.21, 0.1, 0.3]}
            radius={0.045}
            smoothness={3}
            position={[0, -0.202, 0.025]}
            castShadow
          >
            <meshStandardMaterial color={outfit.shoe} roughness={0.62} />
          </RoundedBox>
          <mesh
            position={[0, -0.237, 0.025]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[1.57, 1, 0.25]}
            castShadow
          >
            <capsuleGeometry args={[0.07, 0.17, 6, 20]} />
            <meshStandardMaterial color={OUTFIT.sole} roughness={0.8} />
          </mesh>
        </group>
      </group>

      {/* ---------------------------------------------------------------- */}
      {/* Tronco (camisa na cor do jogador)                                 */}
      {/* ---------------------------------------------------------------- */}
      <RoundedBox
        args={[torsoW, 0.55, torsoD]}
        radius={0.13}
        smoothness={4}
        position={[0, 0.775, 0]}
        castShadow
      >
        <meshStandardMaterial
          color={palette.base}
          roughness={0.55}
          metalness={0.05}
        />
      </RoundedBox>

      {/* ---------------------------------------------------------------- */}
      {/* Detalhes da camisa (variam por estilo)                            */}
      {/* ---------------------------------------------------------------- */}
      {outfit.shirt === 'social' && (
        <>
          {/* Gola social */}
          <RoundedBox
            args={[0.33, 0.06, 0.3]}
            radius={0.03}
            smoothness={3}
            position={[0, 1.025, 0]}
          >
            <meshStandardMaterial color={OUTFIT.collar} roughness={0.7} />
          </RoundedBox>

          {/* Gravata: nó + corpo */}
          <RoundedBox
            args={[0.085, 0.07, 0.035]}
            radius={0.015}
            smoothness={3}
            position={[0, 0.955, front + 0.002]}
          >
            <meshStandardMaterial color={outfit.tie} roughness={0.5} />
          </RoundedBox>
          <RoundedBox
            args={[0.095, 0.22, 0.03]}
            radius={0.02}
            smoothness={3}
            position={[0, 0.835, front]}
          >
            <meshStandardMaterial color={outfit.tie} roughness={0.5} />
          </RoundedBox>

          {/* Cinto com fivela: anel elíptico que acompanha o tronco */}
          <mesh
            position={[0, 0.515, 0]}
            scale={[torsoW / 2 + 0.012, 1, torsoD / 2 + 0.012]}
            castShadow
          >
            <cylinderGeometry args={[1, 1, 0.055, 24]} />
            <meshStandardMaterial color={OUTFIT.belt} roughness={0.6} />
          </mesh>
          <RoundedBox
            args={[0.085, 0.05, 0.028]}
            radius={0.018}
            smoothness={3}
            position={[0, 0.515, front + 0.014]}
          >
            <meshStandardMaterial
              color={OUTFIT.buckle}
              roughness={0.35}
              metalness={0.5}
            />
          </RoundedBox>
        </>
      )}

      {outfit.shirt === 'tee' && (
        <>
          {/* Decote redondo */}
          <mesh position={[0, 1.045, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.12, 0.016, 8, 24]} />
            <meshStandardMaterial color={palette.dark} roughness={0.8} />
          </mesh>

          {/* Crachá no peito */}
          <RoundedBox
            args={[0.24, 0.08, 0.03]}
            radius={0.02}
            smoothness={3}
            position={[0, 0.9, front - 0.005]}
          >
            <meshStandardMaterial
              color={palette.light}
              emissive={palette.light}
              emissiveIntensity={0.12}
              roughness={0.45}
            />
          </RoundedBox>
        </>
      )}

      {outfit.shirt === 'hoodie' && (
        <>
          {/* Capuz abaixado (volume atrás do pescoço) */}
          <RoundedBox
            args={[female ? 0.4 : 0.42, 0.22, 0.2]}
            radius={0.09}
            smoothness={4}
            position={[0, 1.08, -0.12]}
            castShadow
          >
            <meshStandardMaterial color={palette.base} roughness={0.7} />
          </RoundedBox>

          {/* Cordões do capuz */}
          {[-0.055, 0.055].map((x) => (
            <mesh key={x} position={[x, 0.925, front + 0.01]}>
              <cylinderGeometry args={[0.008, 0.008, 0.13, 6]} />
              <meshStandardMaterial color={OUTFIT.collar} roughness={0.7} />
            </mesh>
          ))}

          {/* Bolso canguru */}
          <RoundedBox
            args={[0.32, 0.14, 0.04]}
            radius={0.02}
            smoothness={3}
            position={[0, 0.69, front - 0.002]}
          >
            <meshStandardMaterial color={palette.dark} roughness={0.7} />
          </RoundedBox>
        </>
      )}

      {/* Pescoço (separa visualmente cabeça e tronco) */}
      <RoundedBox
        args={[0.18, 0.08, 0.18]}
        radius={0.035}
        smoothness={3}
        position={[0, 1.06, 0]}
      >
        <meshStandardMaterial color={palette.dark} roughness={0.8} />
      </RoundedBox>

      {/* ---------------------------------------------------------------- */}
      {/* Braços (pivôs nos ombros)                                         */}
      {/* ---------------------------------------------------------------- */}
      {renderArm(leftArmRef, -1)}
      {renderArm(rightArmRef, 1)}

      {/* ---------------------------------------------------------------- */}
      {/* Cabeça + rosto                                                    */}
      {/* ---------------------------------------------------------------- */}
      <RoundedBox
        args={[0.42, 0.42, 0.42]}
        radius={0.13}
        smoothness={4}
        position={[0, 1.3, 0]}
        castShadow
      >
        <meshStandardMaterial color={palette.light} roughness={0.5} />
      </RoundedBox>

      {/* ---------------------------------------------------------------- */}
      {/* Cabelo (define a silhueta masculina/feminina)                     */}
      {/* ---------------------------------------------------------------- */}
      {female ? (
        <>
          {/* Topo do cabelo: base comum a todos os estilos femininos */}
          <HairBlock
            args={[0.43, 0.14, 0.43]}
            radius={0.055}
            position={[0, 1.455, -0.005]}
            color={outfit.hair}
            castShadow
          />

          {/* Franja curta sobre a testa */}
          <HairBlock
            args={[0.39, 0.085, 0.07]}
            radius={0.03}
            position={[0, 1.475, 0.185]}
            color={outfit.hair}
          />

          {outfit.hairStyle === 'long' && (
            <>
              {/* Cabelo comprido caindo atrás, até os ombros */}
              <HairBlock
                args={[0.44, 0.52, 0.1]}
                radius={0.05}
                position={[0, 1.22, -0.2]}
                color={outfit.hair}
                castShadow
              />

              {/* Mechas laterais emoldurando o rosto */}
              {[-0.195, 0.195].map((x) => (
                <HairBlock
                  key={x}
                  args={[0.08, 0.36, 0.12]}
                  radius={0.04}
                  position={[x, 1.25, 0.01]}
                  color={outfit.hair}
                  castShadow
                />
              ))}
            </>
          )}

          {outfit.hairStyle === 'bob' && (
            <>
              {/* Chanel curto na altura do queixo */}
              <HairBlock
                args={[0.44, 0.3, 0.1]}
                radius={0.05}
                position={[0, 1.31, -0.2]}
                color={outfit.hair}
                castShadow
              />

              {/* Mechas laterais mais curtas, acompanhando o rosto */}
              {[-0.195, 0.195].map((x) => (
                <HairBlock
                  key={x}
                  args={[0.08, 0.28, 0.12]}
                  radius={0.04}
                  position={[x, 1.31, 0.01]}
                  color={outfit.hair}
                  castShadow
                />
              ))}
            </>
          )}

          {outfit.hairStyle === 'ponytail' && (
            <>
              {/* Nuca com volume, presa atrás */}
              <HairBlock
                args={[0.43, 0.22, 0.09]}
                radius={0.045}
                position={[0, 1.37, -0.195]}
                color={outfit.hair}
                castShadow
              />

              {/* Rabo de cavalo */}
              <HairBlock
                args={[0.12, 0.28, 0.12]}
                radius={0.055}
                position={[0, 1.21, -0.3]}
                rotation={[-0.18, 0, 0]}
                color={outfit.hair}
                castShadow
              />

              {/* Elástico do rabo de cavalo */}
              <HairBlock
                args={[0.11, 0.04, 0.11]}
                radius={0.02}
                position={[0, 1.38, -0.25]}
                color={outfit.hair}
              />
            </>
          )}
        </>
      ) : (
        <>
          {outfit.hairStyle === 'short' && (
            <>
              {/* Corte curto: topo + nuca */}
              <HairBlock
                args={[0.43, 0.13, 0.43]}
                radius={0.05}
                position={[0, 1.455, -0.005]}
                color={outfit.hair}
                castShadow
              />
              <HairBlock
                args={[0.42, 0.17, 0.06]}
                radius={0.025}
                position={[0, 1.37, -0.195]}
                color={outfit.hair}
              />
            </>
          )}

          {outfit.hairStyle === 'side' && (
            <>
              {/* Topo com repartição lateral */}
              <HairBlock
                args={[0.44, 0.14, 0.44]}
                radius={0.055}
                position={[0, 1.455, -0.005]}
                color={outfit.hair}
                castShadow
              />
              <HairBlock
                args={[0.28, 0.08, 0.08]}
                radius={0.03}
                position={[0.04, 1.48, 0.19]}
                rotation={[0, 0, 0.08]}
                color={outfit.hair}
              />
              <HairBlock
                args={[0.42, 0.16, 0.06]}
                radius={0.025}
                position={[0, 1.37, -0.195]}
                color={outfit.hair}
              />
            </>
          )}

          {outfit.hairStyle === 'spiky' && (
            <>
              {/* Base curta + pontas levantadas */}
              <HairBlock
                args={[0.43, 0.12, 0.43]}
                radius={0.05}
                position={[0, 1.46, -0.005]}
                color={outfit.hair}
                castShadow
              />
              {[
                { x: -0.1, y: 1.52, z: -0.01, rot: -0.18 },
                { x: 0, y: 1.54, z: -0.02, rot: 0 },
                { x: 0.1, y: 1.52, z: -0.01, rot: 0.18 },
              ].map(({ x, y, z, rot }) => (
                <HairBlock
                  key={x}
                  args={[0.1, 0.13, 0.18]}
                  radius={0.035}
                  position={[x, y, z]}
                  rotation={[0, 0, rot]}
                  color={outfit.hair}
                  castShadow
                />
              ))}
              <HairBlock
                args={[0.42, 0.16, 0.06]}
                radius={0.025}
                position={[0, 1.37, -0.195]}
                color={outfit.hair}
              />
            </>
          )}

          {/* Costeletas: acabam de emoldurar o rosto em todos os cortes */}
          {[-0.198, 0.198].map((x) => (
            <HairBlock
              key={x}
              args={[0.04, 0.1, 0.05]}
              radius={0.015}
              position={[x, 1.36, 0.06]}
              color={outfit.hair}
            />
          ))}
        </>
      )}

      {/* Olhos escuros e quentes (esferas para acompanhar a cabeça redonda) */}
      <mesh position={[-0.085, 1.34, 0.19]}>
        <sphereGeometry args={[0.037, 16, 16]} />
        <meshStandardMaterial color="#3b2f2a" roughness={0.35} />
      </mesh>
      {/* Brilho nos olhos para dar vida ao avatar */}
      <mesh position={[-0.097, 1.353, 0.218]}>
        <sphereGeometry args={[0.012, 10, 10]} />
        <meshBasicMaterial color="#fffaf2" />
      </mesh>
      <mesh position={[0.085, 1.34, 0.19]}>
        <sphereGeometry args={[0.037, 16, 16]} />
        <meshStandardMaterial color="#3b2f2a" roughness={0.35} />
      </mesh>
      {/* Brilho nos olhos para dar vida ao avatar */}
      <mesh position={[0.097, 1.353, 0.218]}>
        <sphereGeometry args={[0.012, 10, 10]} />
        <meshBasicMaterial color="#fffaf2" />
      </mesh>

      {/* Sobrancelhas: dão expressão e reforçam a leitura do rosto */}
      {[-0.085, 0.085].map((x) => (
        <RoundedBox
          key={x}
          args={[female ? 0.075 : 0.09, 0.016, 0.02]}
          radius={0.007}
          smoothness={2}
          position={[x, 1.398, 0.207]}
        >
          <meshStandardMaterial color={outfit.hair} roughness={0.7} />
        </RoundedBox>
      ))}

      {/* "Nariz", para deixar claro para onde o avatar olha */}
      <mesh position={[0, 1.24, 0.2]} scale={[1, 0.72, 0.9]}>
        <sphereGeometry args={[0.05, 14, 14]} />
        <meshStandardMaterial color={palette.dark} roughness={0.8} />
      </mesh>
    </group>
  )
}
