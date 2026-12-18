import { sendMediaState, socket } from '../socket'
import { useGameStore } from '../store'
import { useMediaStore } from './mediaStore'

/**
 * ============================================================================
 *  WebRTC — áudio e vídeo reais entre os jogadores
 * ============================================================================
 *  Como funciona:
 *   1. Cada cliente captura mic/câmera com `getUserMedia`.
 *   2. Para cada outro jogador da sala, abrimos uma `RTCPeerConnection`.
 *   3. As ofertas/respostas/candidatos ICE são trocadas pelo Socket.io; o
 *      servidor apenas repassa (sinalização), a mídia vai P2P.
 *   4. O áudio remoto é liberado apenas quando os jogadores estão no raio de
 *      proximidade ou na mesma zona (regra "voz por zonas"). O vídeo fica
 *      disponível para todos — é o que mostra a câmera do outro avatar.
 *   5. O compartilhamento de tela troca a faixa de vídeo APENAS nas conexões
 *      de quem está por perto; para os demais, a câmera continua normal.
 *      A troca é feita com `replaceTrack`, sem renegociar o SDP.
 *
 *  Iniciador determinístico: só o lado com o menor socket.id cria a oferta.
 *  Isso evita "glare" (as duas pontas ofertando ao mesmo tempo) sem precisar
 *  do padrão completo de perfect negotiation.
 *
 *  Recuperação: se o ICE cair (`disconnected`/`failed`), tentamos alguns
 *  ICE restarts e, se ainda não voltar, recriamos a RTCPeerConnection do
 *  zero automaticamente — o mesmo efeito de sair e entrar na sala.
 *
 *  Observação: por padrão usamos STUN público. Em redes com NAT simétrico é
 *  necessário um TURN (configurável por `VITE_TURN_*`); veja o README.
 * ============================================================================
 */

/** Servidores STUN usados para descobrir o IP público (não retransmitem mídia). */
const ICE_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
    ],
  },
]

/**
 * TURN opcional (relay de mídia).
 *
 * STUN só descobre o IP público. Quando as duas pontas estão atrás de NAT
 * simétrico/CGNAT, ou a rede muda no meio da chamada, não existe caminho P2P
 * e a mídia morre. Com um TURN configurado, a reconexão automática consegue
 * atravessar essas redes em vez de exigir que o usuário saia e entre de novo.
 *
 * No build (Vercel), defina:
 *   VITE_TURN_URL=turn:host:3478,turns:host:5349
 *   VITE_TURN_USERNAME=usuario
 *   VITE_TURN_CREDENTIAL=senha
 */
const turnUrl = (import.meta.env.VITE_TURN_URL as string | undefined)?.trim()
const turnUsername = import.meta.env.VITE_TURN_USERNAME as string | undefined
const turnCredential = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined

if (turnUrl) {
  ICE_SERVERS.push({
    urls: turnUrl
      .split(',')
      .map((url) => url.trim())
      .filter(Boolean),
    username: turnUsername,
    credential: turnCredential,
  })
}

/** Tempo que uma conexão pode ficar "disconnected" antes de tentar recuperar. */
const RECOVERY_GRACE_MS = 4000

/** Quantos ICE restarts tentamos antes de reconstruir a conexão do zero. */
const MAX_ICE_RESTARTS = 2

/** Intervalo mínimo entre reconstruções completas do mesmo peer. */
const REBUILD_COOLDOWN_MS = 8000

/** Stream local (mic + câmera). Fica em memória para não pedir permissão 2x. */
let localStream: MediaStream | null = null

/** Evita duas chamadas simultâneas de getUserMedia (ex.: join + toggle). */
let mediaPromise: Promise<MediaStream | null> | null = null

/** Conexões ativas, indexadas pelo id (socket) do jogador remoto. */
const peers = new Map<string, RTCPeerConnection>()

/** Candidatos ICE que chegaram antes da descrição remota estar pronta. */
const pendingIce = new Map<string, RTCIceCandidateInit[]>()

/** Fila por peer: serializa oferta/resposta/candidatos na ordem correta. */
const signalQueues = new Map<string, Promise<void>>()

/** Momento da última reconstrução completa de uma conexão. */
const lastRebuild = new Map<string, number>()

/** ICE restarts já tentados desde a última conexão saudável. */
const recoveryAttempts = new Map<string, number>()

/** Timers de recuperação (evita reagendar a cada evento de ICE). */
const recoveryTimers = new Map<string, number>()

/**
 * Stream remoto montado por peer.
 * Mantemos um único MediaStream por jogador e acrescentamos todas as faixas
 * nele, em vez de confiar em `event.streams[0]` (que pode variar por faixa).
 */
const remoteMediaStreams = new Map<string, MediaStream>()

/**
 * Compartilhamento de tela.
 *
 * O vídeo da tela substitui a câmera APENAS nas conexões de quem está no
 * raio de proximidade/zona (ver `applyScreenRouting`). Para os demais, a
 * câmera continua normal. Assim a tela nunca é enviada a quem está longe.
 */
let screenStream: MediaStream | null = null
let screenTrack: MediaStreamTrack | null = null

/** Sender de vídeo (câmera) de cada peer; trocamos a faixa por peer. */
const videoSenders = new Map<string, RTCRtpSender>()

/**
 * Faixa preta de 1 FPS usada quando o usuário não tem câmera.
 * Ela garante que a linha de vídeo exista desde a negociação inicial, para
 * que o compartilhamento de tela funcione via `replaceTrack` sem renegociar.
 */
let placeholderTrack: MediaStreamTrack | null = null
let placeholderStream: MediaStream | null = null

/**
 * Processamento do microfone antes do envio (filtro + noise gate).
 *
 * A supressão de ruído do navegador (`noiseSuppression`) é fraca e alguns
 * dispositivos/navegadores simplesmente a ignoram. Para garantir o efeito,
 * montamos uma cadeia de Web Audio:
 *
 *   microfone → high-pass (remove rumble) → noise gate → destination
 *
 * A faixa resultante (`track`) substitui a faixa crua nas conexões WebRTC.
 * O gate é um AudioWorklet: roda na thread de áudio e não sofre com o
 * throttling de timers quando a aba está em segundo plano.
 */
interface MicrophoneProcessing {
  context: AudioContext
  source: MediaStreamAudioSourceNode
  highpass: BiquadFilterNode
  gate: AudioWorkletNode
  destination: MediaStreamAudioDestinationNode
  sink: GainNode
  track: MediaStreamTrack
  rawTrack: MediaStreamTrack
}

let microphoneProcessing: MicrophoneProcessing | null = null
let noiseGateModuleUrl: string | null = null

/** Contextos que já carregaram o módulo do worklet (evita registro duplo). */
const workletLoadedContexts = new WeakSet<AudioContext>()

/** Evita montar duas cadeias de processamento ao mesmo tempo. */
let isSettingUpMicrophoneProcessing = false

/**
 * AudioContext compartilhado. Criado dentro do gesto de entrada (submit do
 * formulário) para o navegador liberar a reprodução; assim o processamento
 * consegue iniciar mesmo depois do prompt de permissão do microfone.
 */
let sharedAudioContext: AudioContext | null = null
let resumeAudioContext: (() => void) | null = null

/** Senders de áudio por peer: permite trocar a faixa do gate pela crua. */
const audioSenders = new Map<string, RTCRtpSender>()

/**
 * Nível (dBFS) que abre o gate: voz fica acima, ruído de fundo abaixo.
 * Se o ruído da sala ainda passar, aumente este valor (ex.: -36); se a voz
 * estiver sendo cortada, diminua (ex.: -46).
 */
const NOISE_GATE_OPEN_DB = -40

/** Tempo que o gate continua aberto depois que o nível cai (ms). */
const NOISE_GATE_HOLD_MS = 250

const NOISE_GATE_WORKLET = `
class EchoCavNoiseGate extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'enabled', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'threshold', defaultValue: ${NOISE_GATE_OPEN_DB}, minValue: -100, maxValue: 0, automationRate: 'k-rate' },
      { name: 'holdMs', defaultValue: ${NOISE_GATE_HOLD_MS}, minValue: 0, maxValue: 2000, automationRate: 'k-rate' },
    ]
  }

  constructor() {
    super()
    this.gain = 1
    this.openUntil = 0
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0]
    const output = outputs[0]
    if (!input || input.length === 0 || !output || output.length === 0) {
      return true
    }

    const frames = input[0].length
    let sum = 0
    for (let c = 0; c < input.length; c++) {
      const data = input[c]
      for (let i = 0; i < frames; i++) sum += data[i] * data[i]
    }

    const rms = Math.sqrt(sum / (frames * input.length))
    const db = 20 * Math.log10(rms + 1e-8)
    const holdSamples = (parameters.holdMs[0] / 1000) * sampleRate
    if (db > parameters.threshold[0]) this.openUntil = currentFrame + holdSamples

    const enabled = parameters.enabled[0] >= 0.5
    const target = !enabled || currentFrame < this.openUntil ? 1 : 0

    // Abertura rápida e fechamento mais lento: não corta começo/fim de palavra.
    const tau = target > this.gain ? 0.008 : 0.08
    const coeff = 1 - Math.exp(-(frames / sampleRate) / tau)
    this.gain += (target - this.gain) * coeff

    for (let c = 0; c < output.length; c++) {
      const out = output[c]
      const sourceChannel = input[c] || input[0]
      for (let i = 0; i < out.length; i++) {
        out[i] = sourceChannel[i] * this.gain
      }
    }

    return true
  }
}

registerProcessor('echocav-noise-gate', EchoCavNoiseGate)
`

// ---------------------------------------------------------------------------
// Captura local
// ---------------------------------------------------------------------------

/**
 * Restrições de áudio usadas na captura.
 *
 * Aplicamos as mesmas restrições também no fallback "somente microfone":
 * antes, quando a câmera não existia, o áudio era capturado sem filtro nenhum
 * (`{ audio: true }`) e o ruído de fundo ia direto para os outros jogadores.
 */
function getAudioConstraints(): MediaTrackConstraints {
  const enabled = useMediaStore.getState().noiseSuppression
  return {
    // O cancelamento de eco fica sempre ligado: desligá-lo causa realimentação
    // para quem usa caixas de som. O toggle controla ruído/ganho automático.
    echoCancellation: true,
    noiseSuppression: enabled,
    autoGainControl: enabled,
  }
}

/** Traduz erros comuns de getUserMedia em mensagens amigáveis. */
function describeMediaError(error: unknown): string {
  const name = (error as { name?: string } | null)?.name

  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Permissão de microfone/câmera negada (ou a página não está em HTTPS). Entre liberando os dispositivos nas configurações do navegador — você continua na sala sem mídia.'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Nenhum microfone ou câmera encontrado neste dispositivo. Você pode continuar apenas com o chat de texto.'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'O microfone/câmera está sendo usado por outro aplicativo. Feche-o e recarregue a página.'
  }
  if (name === 'OverconstrainedError') {
    return 'A câmera não suporta a resolução solicitada; tentaremos apenas o microfone. Você pode continuar na sala.'
  }
  return 'Não foi possível acessar microfone/câmera. Você pode continuar usando o chat de texto.'
}

/**
 * Pede acesso ao microfone e à câmera (uma única vez).
 *
 * Estratégia de degradação:
 *   áudio+vídeo → áudio → vídeo → sem mídia.
 * Assim o app continua útil mesmo em máquinas sem webcam.
 */
export function ensureLocalMedia(): Promise<MediaStream | null> {
  // Cria o AudioContext AQUI, de forma síncrona, ainda dentro do clique em
  // "Entrar". Criá-lo só depois do getUserMedia pode ser tarde demais: o
  // navegador suspende o contexto e o gate não iniciaria.
  getAudioContext()

  if (localStream) {
    // Garante o processamento mesmo se a primeira tentativa falhou (ex.:
    // AudioContext suspenso até um gesto).
    void ensureMicrophoneProcessing()
    return Promise.resolve(localStream)
  }
  if (mediaPromise) return mediaPromise

  mediaPromise = (async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw Object.assign(new Error('getUserMedia indisponível'), {
          name: 'SecurityError',
        })
      }

      let stream: MediaStream | null = null

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: getAudioConstraints(),
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 24, max: 30 },
            facingMode: 'user',
          },
        })
      } catch (error) {
        const name = (error as { name?: string } | null)?.name
        // Permissão negada: não adianta tentar de novo com menos dispositivos.
        if (name === 'NotAllowedError' || name === 'SecurityError') throw error

        // Sem webcam? Tenta apenas o microfone (mantendo os filtros de áudio).
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: getAudioConstraints(),
          })
        } catch {
          // Sem microfone? Tenta apenas a câmera.
          stream = await navigator.mediaDevices.getUserMedia({ video: true })
        }
      }

      localStream = stream
      useMediaStore.getState().setLocalStream(stream)
      useMediaStore.getState().setError(null)

      // Monta o noise gate sem bloquear a entrada na sala. Se o navegador
      // demorar a liberar o AudioContext, as conexões começam com a faixa
      // crua e são trocadas para a processada assim que o gate estiver ativo
      // (via `replaceTrack`).
      void ensureMicrophoneProcessing()

      // Reflete nos controles o que realmente foi capturado.
      const store = useGameStore.getState()
      if (!stream.getAudioTracks().length && store.micOn) store.setMicOn(false)
      if (!stream.getVideoTracks().length && store.camOn) store.setCamOn(false)

      applyLocalMediaState()

      // Se já existiam conexões abertas sem as faixas locais, recria para
      // incluir o áudio/vídeo (caso raro: permissão concedida depois do join).
      if (peers.size > 0) {
        closeAllPeers()
        syncPeers()
      }

      return localStream
    } catch (error) {
      useMediaStore.getState().setError(describeMediaError(error))
      return null
    } finally {
      mediaPromise = null
    }
  })()

  return mediaPromise
}

/** Aplica os estados de mic/câmera do store às faixas locais. */
function applyLocalMediaState() {
  if (!localStream) return
  const { micOn, camOn } = useGameStore.getState()

  for (const track of localStream.getAudioTracks()) track.enabled = micOn
  for (const track of localStream.getVideoTracks()) track.enabled = camOn

  // A faixa enviada aos peers é a processada; precisa seguir o mute também.
  if (microphoneProcessing) {
    microphoneProcessing.track.enabled = micOn
    setGateEnabled(useMediaStore.getState().noiseSuppression)
  }
}

/** Faixa de vídeo viva (a câmera pode ter sido encerrada para apagar o LED). */
function getLiveVideoTrack(): MediaStreamTrack | null {
  if (!localStream) return null
  for (const track of localStream.getVideoTracks()) {
    if (track.readyState === 'live') return track
  }
  return null
}

/** Faixa de áudio crua (sem processamento) atualmente viva. */
function getLiveAudioTrack(): MediaStreamTrack | null {
  if (!localStream) return null
  for (const track of localStream.getAudioTracks()) {
    if (track.readyState === 'live') return track
  }
  return null
}

/**
 * Faixa que deve ser enviada aos peers.
 *
 * Usa a faixa processada somente quando o AudioContext está rodando; se ele
 * foi suspenso pelo navegador, devolvemos null e o fluxo cai para a faixa
 * crua (que ainda tem a supressão nativa), em vez de enviar silêncio.
 */
function getOutgoingAudioTrack(): MediaStreamTrack | null {
  const processing = microphoneProcessing
  if (!processing) return null
  if (processing.context.state !== 'running') return null
  if (processing.track.readyState !== 'live') return null
  return processing.track
}

/** Troca a faixa de áudio enviada a todos os peers (sem renegociar o SDP). */
function swapOutgoingAudioTrack(track: MediaStreamTrack) {
  for (const sender of audioSenders.values()) {
    if (sender.track === track) continue
    sender.replaceTrack(track).catch(() => {
      /* peer fechando: ignora */
    })
  }
}

/** Atualiza o parâmetro `enabled` do gate no AudioWorklet. */
function setGateEnabled(enabled: boolean) {
  const processing = microphoneProcessing
  if (!processing) return
  processing.gate.parameters
    .get('enabled')
    ?.setValueAtTime(enabled ? 1 : 0, processing.context.currentTime)
}

/** URL do módulo do AudioWorklet (criada uma vez, reaproveitada). */
function getNoiseGateModuleUrl(): string {
  if (!noiseGateModuleUrl) {
    noiseGateModuleUrl = URL.createObjectURL(
      new Blob([NOISE_GATE_WORKLET], { type: 'application/javascript' })
    )
  }
  return noiseGateModuleUrl
}

/**
 * Cria (ou reaproveita) o AudioContext.
 *
 * Chamada de forma síncrona no início de `ensureLocalMedia`, ainda dentro do
 * clique em "Entrar": assim o navegador considera o contexto liberado e o
 * áudio não fica suspenso depois do prompt de permissão.
 */
function getAudioContext(): AudioContext | null {
  if (sharedAudioContext) return sharedAudioContext

  const AudioContextCtor =
    typeof window !== 'undefined'
      ? window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      : undefined
  if (!AudioContextCtor) return null

  try {
    const context = new AudioContextCtor({ latencyHint: 'interactive' })
    sharedAudioContext = context

    resumeAudioContext = () => {
      if (context.state === 'suspended') {
        void context.resume().catch(() => {})
      }
    }
    window.addEventListener('pointerdown', resumeAudioContext, { passive: true })
    window.addEventListener('keydown', resumeAudioContext)

    // Se o contexto só conseguir iniciar depois de um gesto, monta o
    // processamento assim que ele ficar disponível.
    context.onstatechange = () => {
      if (
        context.state === 'running' &&
        localStream &&
        !microphoneProcessing
      ) {
        void ensureMicrophoneProcessing()
      }
    }

    void context.resume().catch(() => {})
    return context
  } catch (error) {
    console.warn('[webrtc] AudioContext indisponível:', error)
    return null
  }
}

/** Fecha o AudioContext compartilhado e remove os listeners de retomada. */
function disposeAudioContext() {
  const context = sharedAudioContext
  if (!context) return

  sharedAudioContext = null
  context.onstatechange = null

  if (resumeAudioContext) {
    window.removeEventListener('pointerdown', resumeAudioContext)
    window.removeEventListener('keydown', resumeAudioContext)
    resumeAudioContext = null
  }

  void context.close().catch(() => {})
}

/**
 * Garante o processamento do microfone sem montar duas cadeias em paralelo
 * (o AudioContext pode disparar `onstatechange` durante a própria montagem).
 */
async function ensureMicrophoneProcessing(): Promise<void> {
  if (microphoneProcessing) {
    if (microphoneProcessing.context.state === 'suspended') {
      try {
        await microphoneProcessing.context.resume()
      } catch {
        /* sem gesto: tenta de novo no próximo clique */
      }
    }
    return
  }

  if (isSettingUpMicrophoneProcessing) return

  isSettingUpMicrophoneProcessing = true
  try {
    await setupMicrophoneProcessing()
  } finally {
    isSettingUpMicrophoneProcessing = false
  }
}

/**
 * Monta a cadeia microfone → high-pass → noise gate → destination.
 *
 * Deve ser chamada logo após `getUserMedia` (dentro do gesto de entrada), para
 * o AudioContext já nascer liberado. Se o navegador não suportar AudioWorklet
 * ou o contexto não iniciar, seguimos sem processamento (fallback: faixa crua).
 */
async function setupMicrophoneProcessing(): Promise<void> {
  const rawTrack = getLiveAudioTrack()
  if (!rawTrack) return

  const context = getAudioContext()
  if (!context) return

  try {
    if (!context.audioWorklet) {
      throw new Error('AudioWorklet indisponível')
    }

    if (!workletLoadedContexts.has(context)) {
      await context.audioWorklet.addModule(getNoiseGateModuleUrl())
      workletLoadedContexts.add(context)
    }

    await context.resume()
    if (context.state !== 'running') {
      throw new Error(`AudioContext não iniciou (${context.state})`)
    }

    const source = context.createMediaStreamSource(new MediaStream([rawTrack]))
    const highpass = context.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 85
    highpass.Q.value = 0.7

    const gate = new AudioWorkletNode(context, 'echocav-noise-gate', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    })

    const destination = context.createMediaStreamDestination()
    const sink = context.createGain()
    sink.gain.value = 0 // mantém o grafo ativo sem eco nos alto-falantes

    source.connect(highpass)
    highpass.connect(gate)
    gate.connect(destination)
    gate.connect(sink)
    sink.connect(context.destination)

    const track = destination.stream.getAudioTracks()[0]
    if (!track) throw new Error('sem faixa de áudio processada')

    const processing: MicrophoneProcessing = {
      context,
      source,
      highpass,
      gate,
      destination,
      sink,
      track,
      rawTrack,
    }

    // Se o navegador suspender o contexto (ex.: após dormir), volta para a
    // faixa crua e tenta retomar em qualquer gesto do usuário.
    context.onstatechange = () => {
      if (microphoneProcessing !== processing) return

      if (processing.context.state === 'running') {
        swapOutgoingAudioTrack(processing.track)
      } else if (processing.context.state === 'suspended') {
        const raw = getLiveAudioTrack()
        if (raw) swapOutgoingAudioTrack(raw)
        resumeAudioContext?.()
      }
    }

    microphoneProcessing = processing
    setGateEnabled(useMediaStore.getState().noiseSuppression)

    // Aplicado ao estado atual do microfone e ao gate.
    applyLocalMediaState()

    // Se já existiam peers com a faixa crua, passa a enviar a processada.
    swapOutgoingAudioTrack(track)
  } catch (error) {
    console.warn(
      '[webrtc] redução de ruído indisponível neste navegador:',
      error
    )
  }
}

/** Desmonta a cadeia de processamento e libera o AudioContext. */
function disposeMicrophoneProcessing() {
  const processing = microphoneProcessing
  microphoneProcessing = null

  if (processing) {
    try {
      processing.track.stop()
    } catch {
      /* ignorado */
    }

    for (const node of [
      processing.source,
      processing.highpass,
      processing.gate,
      processing.destination,
      processing.sink,
    ]) {
      try {
        node.disconnect()
      } catch {
        /* ignorado */
      }
    }
  }

  disposeAudioContext()
}

/** Substitui o stream local (novo objeto) para a prévia reagir na hora. */
function replaceLocalStream(next: MediaStream | null) {
  localStream = next
  useMediaStore.getState().setLocalStream(next)
}

/**
 * Encerra de fato a faixa de vídeo local.
 *
 * `track.enabled = false` apenas para de enviar quadros e mantém o dispositivo
 * aberto — por isso a luz da webcam continuava acesa. Damos `stop()` na faixa
 * para liberar a câmera e só então trocamos o sender por uma faixa preta.
 */
function stopCameraTracks() {
  if (!localStream) return
  const videos = localStream.getVideoTracks()
  if (videos.length === 0) return

  for (const track of videos) {
    track.stop()
    localStream.removeTrack(track)
  }

  // Reconstrói o stream só com as faixas restantes (áudio).
  replaceLocalStream(new MediaStream(localStream.getTracks()))
  applyScreenRouting()
}

/**
 * (Re)abre a câmera depois de ela ter sido encerrada.
 * Retorna a faixa viva ou null quando não há câmera/permissão.
 */
async function startCameraTrack(): Promise<MediaStreamTrack | null> {
  const existing = getLiveVideoTrack()
  if (existing) {
    existing.enabled = true
    return existing
  }
  if (!localStream) return null
  if (!navigator.mediaDevices?.getUserMedia) return null

  try {
    const media = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 24, max: 30 },
        facingMode: 'user',
      },
    })
    const track = media.getVideoTracks()[0]
    if (!track) return null

    // Mantém o áudio atual e troca apenas a faixa de vídeo.
    const audioTracks = localStream.getTracks().filter((t) => t.kind === 'audio')
    replaceLocalStream(new MediaStream([...audioTracks, track]))
    applyScreenRouting()
    return track
  } catch (error) {
    useMediaStore.getState().setError(describeMediaError(error))
    return null
  }
}

// ---------------------------------------------------------------------------
// Peer connections
// ---------------------------------------------------------------------------

/** O lado com menor id inicia a negociação (regra idêntica nas duas pontas). */
function isInitiator(remoteId: string): boolean {
  const selfId = socket.id
  if (!selfId) return false
  return selfId < remoteId
}

/**
 * Cria (uma única vez) uma faixa de vídeo preta, usada como "espaço reservado"
 * quando o usuário não tem câmera. Isso mantém a linha de vídeo negociada
 * desde o início, permitindo trocar para a tela sem renegociar o SDP.
 */
function getPlaceholderVideoTrack(): MediaStreamTrack | null {
  if (placeholderTrack) return placeholderTrack
  if (typeof document === 'undefined') return null

  try {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 16
    const context = canvas.getContext('2d')
    if (context) {
      context.fillStyle = '#111111'
      context.fillRect(0, 0, canvas.width, canvas.height)
    }

    placeholderStream = canvas.captureStream(1)
    placeholderTrack = placeholderStream.getVideoTracks()[0] ?? null
    return placeholderTrack
  } catch {
    return null
  }
}

/** Cria (ou reaproveita) a conexão com um jogador remoto. */
function createPeer(remoteId: string): RTCPeerConnection | null {
  const existing = peers.get(remoteId)
  if (existing) return existing
  if (!socket.id) return null

  const pc = new RTCPeerConnection({
    iceServers: ICE_SERVERS,
    bundlePolicy: 'max-bundle',
  })

  peers.set(remoteId, pc)
  pendingIce.set(remoteId, [])

  // Envia nossas faixas locais (se já temos permissão). O áudio sai pela
  // faixa processada (noise gate) quando o AudioContext está ativo.
  if (localStream) {
    const outgoingAudio = getOutgoingAudioTrack()
    const outgoingTracks = localStream.getTracks().map((track) =>
      track.kind === 'audio' ? outgoingAudio ?? track : track
    )
    // Evita a mesma faixa duas vezes caso haja mais de um microfone.
    const uniqueTracks = outgoingTracks.filter(
      (track, index) => outgoingTracks.indexOf(track) === index
    )
    const outgoingStream = new MediaStream(uniqueTracks)

    for (const track of uniqueTracks) {
      const sender = pc.addTrack(track, outgoingStream)
      if (track.kind === 'video') videoSenders.set(remoteId, sender)
      if (track.kind === 'audio') audioSenders.set(remoteId, sender)
    }
  }

  // Sem câmera: reserva a linha de vídeo com uma faixa preta. O avatar não
  // mostra a bolha (camOn = false), mas o compartilhamento de tela funciona.
  if (!videoSenders.has(remoteId)) {
    const fallback = getPlaceholderVideoTrack()
    if (fallback) {
      const stream = placeholderStream ?? new MediaStream([fallback])
      const sender = pc.addTrack(fallback, stream)
      videoSenders.set(remoteId, sender)
    }
  }

  pc.onicecandidate = (event) => {
    if (!event.candidate) return
    emitSignal(remoteId, {
      type: 'candidate',
      candidate: event.candidate.toJSON(),
    })
  }

  pc.ontrack = (event) => {
    // Mantém UM MediaStream por peer e acrescenta cada faixa nele.
    //
    // Antes usávamos `event.streams[0]` diretamente. Quando o jogador não tem
    // câmera, o vídeo placeholder chega em OUTRO stream (placeholderStream) e
    // acabava sobrescrevendo o stream que continha o áudio — o <audio> então
    // tocava um stream só de vídeo e o som sumia.
    let stream = remoteMediaStreams.get(remoteId)
    if (!stream) {
      stream = new MediaStream()
      remoteMediaStreams.set(remoteId, stream)
    }

    if (!stream.getTracks().some((track) => track.id === event.track.id)) {
      stream.addTrack(event.track)
    }

    useMediaStore.getState().setRemoteStream(remoteId, stream)
  }

  pc.onconnectionstatechange = () => {
    if (peers.get(remoteId) !== pc) return

    switch (pc.connectionState) {
      case 'connected':
        markHealthy(remoteId)
        break
      case 'failed':
        scheduleRecovery(remoteId, pc, 0)
        break
      case 'disconnected':
        // Dá uma janela para o ICE se recuperar sozinho (ex.: troca de Wi-Fi).
        scheduleRecovery(remoteId, pc, RECOVERY_GRACE_MS)
        break
    }
  }

  // `connectionState` nem sempre reflete a saúde do ICE em todos os
  // navegadores; acompanhamos o estado de ICE também.
  pc.oniceconnectionstatechange = () => {
    if (peers.get(remoteId) !== pc) return

    const state = pc.iceConnectionState
    if (state === 'connected' || state === 'completed') {
      markHealthy(remoteId)
      return
    }
    if (state === 'failed') {
      scheduleRecovery(remoteId, pc, 0)
      return
    }
    if (state === 'disconnected') {
      scheduleRecovery(remoteId, pc, RECOVERY_GRACE_MS)
    }
  }

  return pc
}

/** Conexão voltou a ficar saudável: zera tentativas e timers. */
function markHealthy(remoteId: string) {
  clearRecovery(remoteId)
  recoveryAttempts.delete(remoteId)
}

/** Cancela um timer de recuperação agendado. */
function clearRecovery(remoteId: string) {
  const timer = recoveryTimers.get(remoteId)
  if (timer === undefined) return
  window.clearTimeout(timer)
  recoveryTimers.delete(remoteId)
}

/**
 * Agenda uma tentativa de recuperação.
 * `delay = 0` para falhas definitivas; para `disconnected` usamos uma janela
 * de tolerância, porque trocas rápidas de rede costumam se resolver sozinhas.
 */
function scheduleRecovery(
  remoteId: string,
  pc: RTCPeerConnection,
  delay: number
) {
  if (recoveryTimers.has(remoteId)) return

  const timer = window.setTimeout(() => {
    recoveryTimers.delete(remoteId)

    // A conexão pode ter sido trocada/fechada enquanto o timer corria.
    if (peers.get(remoteId) !== pc) return

    const connection = pc.connectionState
    const ice = pc.iceConnectionState
    const healthy =
      connection === 'connected' ||
      ice === 'connected' ||
      ice === 'completed'

    if (healthy) {
      markHealthy(remoteId)
      return
    }

    attemptRecovery(remoteId, pc)
  }, delay)

  recoveryTimers.set(remoteId, timer)
}

/**
 * Tenta recuperar uma conexão morta.
 *
 * 1. reinicia o ICE e renegocia (o iniciador manda a oferta);
 * 2. se ainda não voltar, reconstrói a RTCPeerConnection do zero — o mesmo
 *    efeito de sair e entrar na sala, porém automático.
 */
function attemptRecovery(remoteId: string, pc: RTCPeerConnection) {
  if (peers.get(remoteId) !== pc) return
  if (pc.signalingState === 'closed') return

  const attempts = recoveryAttempts.get(remoteId) ?? 0
  if (attempts >= MAX_ICE_RESTARTS) {
    if (isInitiator(remoteId)) {
      rebuildPeer(remoteId, true)
    } else {
      // Pede ao iniciador para coordenar a reconstrução.
      emitSignal(remoteId, { type: 'rebuild' })
    }
    return
  }

  recoveryAttempts.set(remoteId, attempts + 1)

  emitSignal(remoteId, { type: 'reconnect' })
  try {
    pc.restartIce()
  } catch {
    /* navegador sem suporte: a reconstrução completa cobre esse caso */
  }

  if (isInitiator(remoteId)) {
    enqueue(remoteId, () => negotiate(remoteId, pc, true))
  }
}

/**
 * Recebe um pedido de reconexão do outro lado.
 * Não devolve outro pedido (evita ping-pong): apenas reinicia o ICE e, se
 * formos o iniciador, refaz a oferta.
 */
function handleReconnectRequest(remoteId: string, pc: RTCPeerConnection) {
  if (peers.get(remoteId) !== pc) return

  const attempts = (recoveryAttempts.get(remoteId) ?? 0) + 1
  recoveryAttempts.set(remoteId, attempts)

  try {
    pc.restartIce()
  } catch {
    /* ignorado */
  }

  if (!isInitiator(remoteId)) return

  if (attempts >= MAX_ICE_RESTARTS) {
    rebuildPeer(remoteId, true)
    return
  }

  enqueue(remoteId, () => negotiate(remoteId, pc, true))
}

/**
 * Descarta a conexão atual e cria outra do zero.
 *
 * Só o iniciador coordena: ele avisa o outro lado (`notify`) e os dois
 * recriam juntos. Assim não ficamos com duas ofertas concorrentes.
 */
function rebuildPeer(remoteId: string, notify: boolean) {
  if (notify) {
    const now = Date.now()
    if (now - (lastRebuild.get(remoteId) ?? 0) < REBUILD_COOLDOWN_MS) {
      const pc = peers.get(remoteId)
      if (pc) scheduleRecovery(remoteId, pc, REBUILD_COOLDOWN_MS)
      return
    }
    lastRebuild.set(remoteId, now)
    emitSignal(remoteId, { type: 'rebuild' })
  }

  closePeer(remoteId)

  const pc = createPeer(remoteId)
  if (pc && isInitiator(remoteId)) {
    enqueue(remoteId, () => negotiate(remoteId, pc, true))
  }

  // O novo sender começa com a câmera/placeholder; se o jogador estiver
  // compartilhando a tela, reaplica o roteamento para quem está por perto.
  applyScreenRouting()
}

/** Trata um pedido de reconstrução vindo do outro lado. */
function handleRebuildRequest(remoteId: string) {
  if (isInitiator(remoteId)) {
    // Este lado é o dono da negociação; coordena a reconstrução.
    rebuildPeer(remoteId, true)
  } else {
    rebuildPeer(remoteId, false)
  }
}

/** Fecha uma conexão e limpa o stream remoto associado. */
function closePeer(remoteId: string) {
  const pc = peers.get(remoteId)
  if (!pc) return

  pc.onicecandidate = null
  pc.ontrack = null
  pc.onconnectionstatechange = null
  pc.oniceconnectionstatechange = null

  try {
    pc.close()
  } catch {
    /* ignorado */
  }

  peers.delete(remoteId)
  pendingIce.delete(remoteId)
  signalQueues.delete(remoteId)
  clearRecovery(remoteId)
  recoveryAttempts.delete(remoteId)
  videoSenders.delete(remoteId)
  audioSenders.delete(remoteId)
  remoteMediaStreams.delete(remoteId)
  useMediaStore.getState().removeRemoteStream(remoteId)
}

/** Fecha todas as conexões (usado em disconnect/reconexão). */
export function closeAllPeers() {
  for (const id of [...peers.keys()]) closePeer(id)
  lastRebuild.clear()
}

/** Envia um sinal pelo Socket.io, se ainda estivermos conectados. */
function emitSignal(
  targetId: string,
  data: { type: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }
) {
  if (!socket.connected) return
  socket.emit('rtc:signal', { to: targetId, data })
}

/** Serializa as operações assíncronas de um peer (evita corrida de SDP). */
function enqueue(remoteId: string, task: () => Promise<void>) {
  const previous = signalQueues.get(remoteId) ?? Promise.resolve()
  const next = previous
    .then(task)
    .catch((error) => console.warn('[webrtc] sinalização falhou:', error))
  signalQueues.set(remoteId, next)
}

/**
 * Cria a oferta (somente o iniciador).
 * `force` permite renegociar mesmo se `connectionState` ainda disser
 * "connected" (caso de um ICE restart que precisa de nova oferta).
 */
async function negotiate(
  remoteId: string,
  pc: RTCPeerConnection,
  force = false
) {
  if (!isInitiator(remoteId)) return
  if (peers.get(remoteId) !== pc) return
  if (pc.signalingState !== 'stable') return
  if (!force && pc.connectionState === 'connected') return

  const offer = await pc.createOffer()
  await pc.setLocalDescription(offer)

  emitSignal(remoteId, { type: 'offer', sdp: pc.localDescription! })
}

/** Aplica os candidatos que chegaram antes da descrição remota. */
async function flushPendingIce(remoteId: string, pc: RTCPeerConnection) {
  const list = pendingIce.get(remoteId)
  if (!list?.length) return

  pendingIce.set(remoteId, [])
  for (const candidate of list) {
    try {
      await pc.addIceCandidate(candidate)
    } catch {
      /* candidato atrasado/duplicado: ignora */
    }
  }
}

/**
 * Processa um sinal recebido do servidor.
 * Sempre roda dentro da fila do peer para preservar a ordem.
 */
function handleSignal(payload: {
  from?: string
  data?: { type?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }
}) {
  const from = payload?.from
  const data = payload?.data
  if (!from || !data?.type) return

  // Ignora sinais de jogadores que já saíram da sala.
  if (!useGameStore.getState().players[from]) return

  enqueue(from, async () => {
    let pc: RTCPeerConnection | null = peers.get(from) ?? null
    if (!pc) pc = createPeer(from)
    if (!pc) return

    // Pedido de reconexão: o outro lado detectou que a mídia parou.
    if (data.type === 'reconnect') {
      handleReconnectRequest(from, pc)
      return
    }

    // Pedido de reconstrução completa da conexão (equivalente a sair/entrar).
    if (data.type === 'rebuild') {
      handleRebuildRequest(from)
      return
    }

    if (data.type === 'offer' && data.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(data.sdp))
      await flushPendingIce(from, pc)

      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      emitSignal(from, { type: 'answer', sdp: pc.localDescription! })
      return
    }

    if (data.type === 'answer' && data.sdp) {
      // Só aceita resposta se realmente enviamos uma oferta.
      if (pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp))
        await flushPendingIce(from, pc)
      }
      return
    }

    if (data.type === 'candidate' && data.candidate) {
      if (pc.remoteDescription) {
        try {
          await pc.addIceCandidate(data.candidate)
        } catch {
          /* candidato inválido: ignora */
        }
      } else {
        pendingIce.get(from)?.push(data.candidate)
      }
    }
  })
}

/**
 * Alinha as conexões com a lista de jogadores atual:
 *  - abre conexão com quem entrou;
 *  - fecha conexão com quem saiu.
 *
 * Conectamos com TODOS os jogadores (não só os próximos) para que a câmera
 * já esteja pronta quando alguém se aproximar. O áudio remoto é que fica mudo
 * fora da zona de proximidade (ver `RemoteAudio`); a miniatura de vídeo só
 * aparece para quem está por perto (ver `CameraDock`).
 */
export function syncPeers() {
  const { players, selfId, status } = useGameStore.getState()
  if (status !== 'online' || !selfId) return

  const remoteIds = Object.keys(players).filter((id) => id !== selfId)
  const wanted = new Set(remoteIds)

  for (const id of remoteIds) {
    const pc = createPeer(id)
    if (!pc) continue
    if (isInitiator(id)) enqueue(id, () => negotiate(id, pc))
  }

  for (const id of [...peers.keys()]) {
    if (!wanted.has(id)) closePeer(id)
  }

  // Se a tela já está sendo compartilhada, aplica o roteamento aos peers novos.
  applyScreenRouting()
}

// ---------------------------------------------------------------------------
// Compartilhamento de tela
// ---------------------------------------------------------------------------

/**
 * Decide, para cada peer, se ele recebe a tela ou a câmera.
 *
 * Regra: a tela só é enviada para quem está na lista de conexões de
 * proximidade/zona (`state.connections`). Para os demais, o sender continua
 * com a faixa da câmera (ou com a faixa preta reservada).
 *
 * Como `replaceTrack` mantém a mesma linha de vídeo, não há renegociação.
 */
function applyScreenRouting() {
  const { screenOn, connections } = useGameStore.getState()
  const nearby = new Set(connections.map((connection) => connection.id))
  const cameraTrack = getLiveVideoTrack()
  const fallbackTrack = cameraTrack ?? getPlaceholderVideoTrack()

  for (const [remoteId, sender] of videoSenders) {
    const shouldSendScreen = screenOn && nearby.has(remoteId)
    const target = shouldSendScreen ? screenTrack : fallbackTrack

    if (sender.track !== target) {
      sender.replaceTrack(target).catch(() => {
        /* peer fechando: ignora */
      })
    }
  }
}

/** Liga/desliga o compartilhamento de tela do jogador local. */
export async function setScreenEnabled(on: boolean) {
  if (on) {
    if (screenTrack) return

    if (!navigator.mediaDevices?.getDisplayMedia) {
      useMediaStore
        .getState()
        .setError(
          'Este navegador não suporta compartilhamento de tela. Use Chrome, Edge ou Firefox atualizado.'
        )
      return
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false,
      })
      const track = stream.getVideoTracks()[0]
      if (!track) {
        for (const item of stream.getTracks()) item.stop()
        throw Object.assign(new Error('Sem faixa de vídeo'), {
          name: 'NotFoundError',
        })
      }

      screenStream = stream
      screenTrack = track

      // O usuário pode encerrar pelo botão nativo do navegador.
      track.addEventListener('ended', () => {
        void setScreenEnabled(false)
      })

      useGameStore.getState().setScreenOn(true)
      useMediaStore.getState().setScreenStream(stream)
      useMediaStore.getState().setError(null)
      applyScreenRouting()

      const store = useGameStore.getState()
      sendMediaState(store.micOn, store.camOn, true)
    } catch (error) {
      const name = (error as { name?: string } | null)?.name
      // Cancelar o seletor de tela não é um erro que precise de aviso.
      if (name !== 'NotAllowedError' && name !== 'AbortError') {
        useMediaStore
          .getState()
          .setError(
            'Não foi possível compartilhar a tela. Verifique a permissão do navegador e tente novamente.'
          )
      }
      useGameStore.getState().setScreenOn(false)
    }
    return
  }

  // Parar compartilhamento: encerra as faixas e devolve a câmera aos peers.
  if (screenStream) {
    for (const track of screenStream.getTracks()) track.stop()
  }
  screenStream = null
  screenTrack = null

  useGameStore.getState().setScreenOn(false)
  useMediaStore.getState().setScreenStream(null)
  applyScreenRouting()

  const store = useGameStore.getState()
  sendMediaState(store.micOn, store.camOn, false)
}

// ---------------------------------------------------------------------------
// Controles de mic/câmera (chamados pela BottomBar)
// ---------------------------------------------------------------------------

/** Liga/desliga o microfone local e avisa a sala. */
export async function setMicEnabled(on: boolean) {
  useGameStore.getState().setMicOn(on)

  if (on && !localStream) {
    await ensureLocalMedia()
    // Sem permissão/dispositivo: mantém o botão coerente com a realidade.
    if (!localStream) useGameStore.getState().setMicOn(false)
  }

  // Clique é um gesto: aproveita para (re)criar o gate se necessário.
  if (on) void ensureMicrophoneProcessing()

  applyLocalMediaState()
  const store = useGameStore.getState()
  sendMediaState(store.micOn, store.camOn, store.screenOn)
}

/** Liga/desliga a câmera local e avisa a sala. */
export async function setCamEnabled(on: boolean) {
  useGameStore.getState().setCamOn(on)

  if (on) {
    if (!localStream) {
      await ensureLocalMedia()
      // Sem permissão/câmera: mantém o botão coerente com a realidade.
      if (!localStream || !useGameStore.getState().camOn) {
        useGameStore.getState().setCamOn(false)
      }
    } else {
      // A câmera pode ter sido encerrada (para apagar o LED); reabre.
      const track = await startCameraTrack()
      if (!track) useGameStore.getState().setCamOn(false)
    }
  } else {
    // Encerra a faixa de vídeo para apagar a luz física da câmera.
    // A linha de vídeo continua negociada graças à faixa preta reservada.
    stopCameraTracks()
  }

  applyLocalMediaState()
  const store = useGameStore.getState()
  sendMediaState(store.micOn, store.camOn, store.screenOn)
}

/**
 * Liga/desliga a redução de ruído do microfone local em tempo real.
 *
 * `applyConstraints` reconfigura a faixa já capturada, sem parar a
 * transmissão nem renegociar o WebRTC. A preferência também fica salva e é
 * usada na próxima captura (inclusive no fallback de áudio sem câmera).
 */
export async function setNoiseSuppressionEnabled(enabled: boolean) {
  useMediaStore.getState().setNoiseSuppression(enabled)
  setGateEnabled(enabled)

  if (!localStream) {
    // Ainda sem mídia: a preferência será aplicada na próxima captura.
    return
  }

  // Se o processamento não tinha iniciado (ex.: AudioContext suspenso),
  // tenta de novo — este toggle é acionado por um clique (gesto do usuário).
  void ensureMicrophoneProcessing()

  await Promise.all(
    localStream.getAudioTracks().map(async (track) => {
      try {
        await track.applyConstraints({
          echoCancellation: true,
          noiseSuppression: enabled,
          autoGainControl: enabled,
        })
      } catch (error) {
        // Alguns dispositivos não permitem reconfigurar a faixa; o gate do
        // AudioWorklet continua garantindo a redução de ruído.
        console.warn(
          '[webrtc] não foi possível alterar a redução de ruído do navegador:',
          error
        )
      }
    })
  )
}

// ---------------------------------------------------------------------------
// Diagnóstico (usado só em desenvolvimento / testes)
// ---------------------------------------------------------------------------

export function getMediaDebugSnapshot() {
  return {
    local: localStream
      ? {
          id: localStream.id,
          audio: localStream.getAudioTracks().length,
          video: localStream.getVideoTracks().length,
        }
      : null,
    screen: screenStream
      ? {
          id: screenStream.id,
          video: screenStream.getVideoTracks().length,
        }
      : null,
    audioProcessing: microphoneProcessing
      ? {
          context: microphoneProcessing.context.state,
          gateEnabled: useMediaStore.getState().noiseSuppression,
        }
      : null,
    peers: [...peers.entries()].map(([id, pc]) => ({
      id,
      connectionState: pc.connectionState,
      iceConnectionState: pc.iceConnectionState,
      signalingState: pc.signalingState,
      senders: pc.getSenders().map((sender) => sender.track?.kind ?? null),
      receivers: pc.getReceivers().map((receiver) => receiver.track.kind),
    })),
  }
}

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------

/** Para as faixas locais e fecha tudo (ao desmontar a tela do jogo). */
export function teardownMedia() {
  closeAllPeers()
  disposeMicrophoneProcessing()
  if (localStream) {
    for (const track of localStream.getTracks()) track.stop()
    localStream = null
  }
  if (screenStream) {
    for (const track of screenStream.getTracks()) track.stop()
    screenStream = null
    screenTrack = null
  }
  useMediaStore.getState().setLocalStream(null)
  useMediaStore.getState().setScreenStream(null)
  useMediaStore.getState().setAudioBlocked(false)
  useGameStore.getState().setScreenOn(false)
}

/**
 * Registra os listeners de sinalização uma única vez.
 * Retorna uma função de limpeza.
 */
export function startWebRTC() {
  const onSignal = (payload: {
    from?: string
    data?: { type?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }
  }) => handleSignal(payload)

  // Em queda de rede as conexões antigas morrem junto com os ids de socket.
  const onDisconnect = () => closeAllPeers()

  // Ao reconectar, o `init` trará os novos ids e o syncPeers cria tudo de novo.
  const onConnect = () => {
    void ensureLocalMedia()
  }

  socket.on('rtc:signal', onSignal)
  socket.on('disconnect', onDisconnect)
  socket.on('connect', onConnect)

  // Rede de segurança: alguns navegadores não emitem todos os eventos de ICE
  // (principalmente ao trocar de rede). A varredura garante que uma conexão
  // morta acabe entrando no fluxo de recuperação.
  const healthCheck = window.setInterval(() => {
    if (useGameStore.getState().status !== 'online') return

    for (const [remoteId, pc] of peers) {
      const connection = pc.connectionState
      const ice = pc.iceConnectionState

      if (connection === 'failed' || ice === 'failed') {
        scheduleRecovery(remoteId, pc, 0)
      } else if (connection === 'disconnected' || ice === 'disconnected') {
        scheduleRecovery(remoteId, pc, RECOVERY_GRACE_MS)
      }
    }
  }, 5000)

  // Sempre que a lista de IDs mudar (entrou/saiu/reconectou), realinha.
  // Comparamos apenas os ids porque posições/mídia mudam a 15 Hz e não
  // devem disparar reconexões desnecessárias.
  const idsSignature = (players: Record<string, unknown>) =>
    Object.keys(players).sort().join('|')

  let lastIds = idsSignature(useGameStore.getState().players)

  const unsubscribe = useGameStore.subscribe((state, previous) => {
    // Mudou quem está por perto: reavalia quem recebe a tela compartilhada.
    if (state.connections !== previous.connections) {
      applyScreenRouting()
    }

    if (state.status !== previous.status) {
      lastIds = ''
      syncPeers()
      return
    }

    const ids = idsSignature(state.players)
    if (ids !== lastIds) {
      lastIds = ids
      syncPeers()
    }
  })

  return () => {
    unsubscribe()
    window.clearInterval(healthCheck)
    socket.off('rtc:signal', onSignal)
    socket.off('disconnect', onDisconnect)
    socket.off('connect', onConnect)
  }
}
