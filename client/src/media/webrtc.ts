import {
  LocalAudioTrack,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client'
import { sendMediaState, socket } from '../socket'
import { useGameStore } from '../store'
import { useMediaStore } from './mediaStore'

/**
 * ============================================================================
 *  LiveKit — áudio, vídeo e tela via SFU
 * ============================================================================
 *  Como funciona:
 *   1. Cada cliente captura mic/câmera localmente com `getUserMedia`.
 *   2. O servidor Colyseus emite um token LiveKit por `rtc:token`, com
 *      identidade igual ao `sessionId` do jogador.
 *   3. Publicamos no LiveKit:
 *        - `Microphone`: áudio processado (high-pass + noise gate) ou cru;
 *        - `Camera`: câmera local;
 *        - `ScreenShare`: tela compartilhada (track separada).
 *   4. Todos assinam as tracks remotas (autoSubscribe), mas a UI e o mixer
 *      aplicam a regra de proximidade:
 *        - áudio: presente no MediaStream do jogador, mas o `<audio>` só
 *          desmuta quando ele está em `connections`;
 *        - vídeo: o MediaStream remoto recebe a câmera ou a tela conforme
 *          `player.screenOn && nearby`; trocamos a track dentro do mesmo
 *          `MediaStream` para a UI não recriar elementos de vídeo.
 *   5. O compartilhamento de tela usa uma track própria no SFU; a restrição
 *      visual continua sendo feita por `CameraDock`/`ScreenShareOverlay` via
 *      `connections`.
 *
 *  O áudio processado pelo AudioWorklet substitui a track publicada via
 *  `LocalAudioTrack.replaceTrack` (sem renegociar nem parar a captura crua).
 * ============================================================================
 */

/**
 * Processamento do microfone antes do envio (filtro + noise gate).
 *
 * A supressão de ruído do navegador (`noiseSuppression`) é fraca e alguns
 * dispositivos/navegadores simplesmente a ignoram. Para garantir o efeito,
 * montamos uma cadeia de Web Audio:
 *
 *   microfone → high-pass (remove rumble) → noise gate → destination
 *
 * A faixa resultante (`track`) substitui a faixa crua publicada no LiveKit.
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

/** Stream local (mic + câmera). Fica em memória para não pedir permissão 2x. */
let localStream: MediaStream | null = null

/** Evita duas chamadas simultâneas de getUserMedia (ex.: join + toggle). */
let mediaPromise: Promise<MediaStream | null> | null = null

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
    void syncLocalPublishing()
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
      // demorar a liberar o AudioContext, a track crua já é publicada e é
      // trocada pela processada assim que o gate estiver ativo.
      void ensureMicrophoneProcessing()

      // Reflete nos controles o que realmente foi capturado.
      const store = useGameStore.getState()
      if (!stream.getAudioTracks().length && store.micOn) store.setMicOn(false)
      if (!stream.getVideoTracks().length && store.camOn) store.setCamOn(false)

      applyLocalMediaState()

      // Publica no LiveKit o que acabou de ser capturado (ou atualiza a track
      // processada) e realinha os streams remotos, se já houver sala ativa.
      void syncLocalPublishing()
      syncPeers()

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

  // A faixa enviada ao SFU é a processada; precisa seguir o mute também.
  if (microphoneProcessing) {
    microphoneProcessing.track.enabled = micOn
    setGateEnabled(useMediaStore.getState().noiseSuppression)
  }

  applyPublishedAudioMute()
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
 * Faixa que deve ser enviada ao SFU.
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

/**
 * Pede uma reconciliação das faixas publicadas no LiveKit.
 * A troca efetiva (áudio processado ↔ cru) acontece via `replaceTrack`
 * dentro de `reconcileLocalTracksOnce`.
 */
function swapOutgoingAudioTrack(_track: MediaStreamTrack) {
  void syncLocalPublishing()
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
    console.warn('[livekit] AudioContext indisponível:', error)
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

    // Se já existia áudio publicado, troca a track crua pela processada.
    swapOutgoingAudioTrack(track)
  } catch (error) {
    console.warn(
      '[livekit] redução de ruído indisponível neste navegador:',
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
 * para liberar a câmera e removemos a track publicada no LiveKit.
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
  void syncLocalPublishing()
}

/**
 * (Re)abre a câmera depois de ela ter sido encerrada.
 * Retorna a faixa viva ou null quando não há câmera/permissão.
 */
async function startCameraTrack(): Promise<MediaStreamTrack | null> {
  const existing = getLiveVideoTrack()
  if (existing) {
    existing.enabled = true
    void syncLocalPublishing()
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
    void syncLocalPublishing()
    return track
  } catch (error) {
    useMediaStore.getState().setError(describeMediaError(error))
    return null
  }
}

// ---------------------------------------------------------------------------
// LiveKit — sessão do jogador
// ---------------------------------------------------------------------------

interface RtcTokenResponse {
  ok?: boolean
  url?: string
  room?: string
  token?: string
  error?: string
}

type RemoteSlot = 'audio' | 'camera' | 'screen'

interface RemoteMediaBucket {
  audio: RemoteTrack | null
  camera: RemoteTrack | null
  screen: RemoteTrack | null
}

interface ComposedRemoteStream {
  stream: MediaStream
  audioTrack: MediaStreamTrack | null
  videoTrack: MediaStreamTrack | null
}

/** Tracks remotas por identidade (= `sessionId` do jogador no Colyseus). */
const remoteMedia = new Map<string, RemoteMediaBucket>()

/** MediaStream estável por jogador remoto, consumido pela UI. */
const remoteStreamEntries = new Map<string, ComposedRemoteStream>()

/** Sala LiveKit ativa. */
let livekitRoom: Room | null = null
let livekitConnected = false
let connectedIdentity: string | null = null
let livekitConnecting: Promise<Room | null> | null = null
let livekitClosePromise: Promise<void> = Promise.resolve()

/** Incrementado a cada fechamento: invalida tentativas assíncronas antigas. */
let connectionGeneration = 0

/** Remove listeners da sala atual (evita eventos de salas já fechadas). */
let roomHandlerCleanup: (() => void) | null = null

/** Tracks locais publicadas no LiveKit. */
let publishedAudio: LocalAudioTrack | null = null
let publishedCamera: LocalVideoTrack | null = null
let publishedScreen: LocalVideoTrack | null = null

/** Serializa a reconciliação das publicações locais. */
let reconcileInFlight: Promise<void> | null = null
let reconcileAgain = false

/** Compartilhamento de tela local. */
let screenStream: MediaStream | null = null
let screenTrack: MediaStreamTrack | null = null

function isLivekitOnline(): boolean {
  return Boolean(
    livekitRoom &&
      livekitConnected &&
      connectedIdentity &&
      connectedIdentity === useGameStore.getState().selfId
  )
}

/** Mantém o estado de mudo da track de áudio publicado alinhado ao botão. */
function applyPublishedAudioMute() {
  const track = publishedAudio
  if (!track) return
  const micOn = useGameStore.getState().micOn
  // Usa sempre a chamada correspondente ao estado atual: o mute/unmute do
  // LiveKit é serializado internamente e o último pedido vence mesmo em
  // cliques rápidos.
  void (micOn ? track.unmute() : track.mute()).catch(() => {})
}

/**
 * Publica/despublica/troca as tracks locais conforme o estado atual.
 * Executa em loop até não haver novas solicitações durante uma rodada.
 */
function syncLocalPublishing(): Promise<void> {
  if (reconcileInFlight) {
    reconcileAgain = true
    return reconcileInFlight
  }

  const run = (async () => {
    try {
      do {
        reconcileAgain = false
        await reconcileLocalTracksOnce()
      } while (reconcileAgain)
    } catch (error) {
      console.warn('[livekit] falha ao sincronizar mídia local:', error)
    } finally {
      reconcileInFlight = null
    }
  })()

  reconcileInFlight = run
  return run
}

async function reconcileLocalTracksOnce(): Promise<void> {
  const room = livekitRoom
  if (!room || !isLivekitOnline()) return

  const participant = room.localParticipant
  const store = useGameStore.getState()

  // -------------------------------------------------------------------------
  // Áudio do microfone (processado quando o gate está ativo; senão cru)
  // -------------------------------------------------------------------------
  const rawAudio = getLiveAudioTrack()
  const desiredAudio = rawAudio
    ? getOutgoingAudioTrack() ?? rawAudio
    : null

  if (desiredAudio) {
    if (publishedAudio) {
      if (publishedAudio.mediaStreamTrack !== desiredAudio) {
        try {
          await publishedAudio.replaceTrack(desiredAudio)
        } catch (error) {
          console.warn('[livekit] troca de track de áudio falhou:', error)
        }
        if (livekitRoom !== room || !isLivekitOnline()) return
      }
    } else {
      const track = new LocalAudioTrack(desiredAudio, undefined, true)
      try {
        await participant.publishTrack(track, {
          source: Track.Source.Microphone,
        })
      } catch (error) {
        console.warn('[livekit] publicação do microfone falhou:', error)
        return
      }
      if (livekitRoom !== room || !isLivekitOnline()) {
        void participant.unpublishTrack(track, true).catch(() => {})
        return
      }
      publishedAudio = track
    }
  } else if (publishedAudio) {
    const track = publishedAudio
    publishedAudio = null
    try {
      await participant.unpublishTrack(track, true)
    } catch (error) {
      console.warn('[livekit] remoção do microfone falhou:', error)
    }
    if (livekitRoom !== room || !isLivekitOnline()) return
  }

  // -------------------------------------------------------------------------
  // Câmera (só é publicada/capturada quando `camOn` está ligado)
  // -------------------------------------------------------------------------
  const cameraSource = store.camOn ? getLiveVideoTrack() : null

  if (cameraSource) {
    if (publishedCamera && publishedCamera.mediaStreamTrack !== cameraSource) {
      const old = publishedCamera
      publishedCamera = null
      try {
        await participant.unpublishTrack(old, true)
      } catch (error) {
        console.warn('[livekit] remoção da câmera anterior falhou:', error)
      }
      if (livekitRoom !== room || !isLivekitOnline()) return
    }

    if (!publishedCamera) {
      const track = new LocalVideoTrack(cameraSource, undefined, true)
      try {
        await participant.publishTrack(track, {
          source: Track.Source.Camera,
        })
      } catch (error) {
        console.warn('[livekit] publicação da câmera falhou:', error)
        return
      }
      if (livekitRoom !== room || !isLivekitOnline()) {
        void participant.unpublishTrack(track, true).catch(() => {})
        return
      }
      publishedCamera = track
    }
  } else if (publishedCamera) {
    const track = publishedCamera
    publishedCamera = null
    try {
      await participant.unpublishTrack(track, true)
    } catch (error) {
      console.warn('[livekit] remoção da câmera falhou:', error)
    }
    if (livekitRoom !== room || !isLivekitOnline()) return
  }

  // -------------------------------------------------------------------------
  // Compartilhamento de tela
  // -------------------------------------------------------------------------
  const screenSource =
    store.screenOn && screenTrack && screenTrack.readyState === 'live'
      ? screenTrack
      : null

  if (screenSource) {
    if (publishedScreen && publishedScreen.mediaStreamTrack !== screenSource) {
      const old = publishedScreen
      publishedScreen = null
      try {
        await participant.unpublishTrack(old, true)
      } catch (error) {
        console.warn('[livekit] remoção da tela anterior falhou:', error)
      }
      if (livekitRoom !== room || !isLivekitOnline()) return
    }

    if (!publishedScreen) {
      const track = new LocalVideoTrack(screenSource, undefined, true)
      try {
        await participant.publishTrack(track, {
          source: Track.Source.ScreenShare,
        })
      } catch (error) {
        console.warn('[livekit] publicação da tela falhou:', error)
        return
      }
      if (livekitRoom !== room || !isLivekitOnline()) {
        void participant.unpublishTrack(track, true).catch(() => {})
        return
      }
      publishedScreen = track
    }
  } else if (publishedScreen) {
    const track = publishedScreen
    publishedScreen = null
    try {
      await participant.unpublishTrack(track, true)
    } catch (error) {
      console.warn('[livekit] remoção da tela falhou:', error)
    }
    if (livekitRoom !== room || !isLivekitOnline()) return
  }

  // Reaplica o estado do botão de mic (a construção da LocalAudioTrack pode
  // ter deixado `enabled = true` antes desta reconciliação terminar).
  applyLocalMediaState()
}

/** Classifica uma track remota pela origem publicada pelo LiveKit. */
function classifyRemoteTrack(
  publication: RemoteTrackPublication,
  track: RemoteTrack
): RemoteSlot {
  const source = publication.source || track.source
  if (source === Track.Source.Camera) return 'camera'
  if (source === Track.Source.ScreenShare) return 'screen'
  if (
    source === Track.Source.Microphone ||
    source === Track.Source.ScreenShareAudio
  ) {
    return 'audio'
  }
  return track.kind === Track.Kind.Audio ? 'audio' : 'camera'
}

function getOrCreateRemoteBucket(identity: string): RemoteMediaBucket {
  let bucket = remoteMedia.get(identity)
  if (!bucket) {
    bucket = { audio: null, camera: null, screen: null }
    remoteMedia.set(identity, bucket)
  }
  return bucket
}

function handleTrackSubscribed(
  track: RemoteTrack,
  publication: RemoteTrackPublication,
  participant: RemoteParticipant
) {
  const id = participant.identity
  if (
    !id ||
    id === socket.id ||
    id === useGameStore.getState().selfId
  ) {
    return
  }

  const bucket = getOrCreateRemoteBucket(id)
  const slot = classifyRemoteTrack(publication, track)
  const previous = bucket[slot]
  if (previous && previous !== track) {
    try {
      previous.stop()
    } catch {
      /* track antiga já encerrada */
    }
  }
  bucket[slot] = track
  recomposeRemoteStream(id)
}

function handleTrackUnsubscribed(
  track: RemoteTrack,
  _publication: RemoteTrackPublication,
  participant: RemoteParticipant
) {
  const id = participant.identity
  const bucket = remoteMedia.get(id)
  try {
    track.stop()
  } catch {
    /* já encerrada */
  }
  if (!bucket) return

  let changed = false
  for (const slot of ['audio', 'camera', 'screen'] as const) {
    if (bucket[slot] === track) {
      bucket[slot] = null
      changed = true
    }
  }
  if (!bucket.audio && !bucket.camera && !bucket.screen) {
    remoteMedia.delete(id)
  }
  if (changed) recomposeRemoteStream(id)
}

function handleParticipantDisconnected(participant: RemoteParticipant) {
  const id = participant.identity
  const bucket = remoteMedia.get(id)
  if (bucket) {
    for (const slot of ['audio', 'camera', 'screen'] as const) {
      const track = bucket[slot]
      if (!track) continue
      try {
        track.stop()
      } catch {
        /* já encerrada */
      }
    }
    remoteMedia.delete(id)
  }
  removeComposedRemoteStream(id)
}

/** Remove o MediaStream remoto do store (o `<audio>`/`<video>` desmonta). */
function removeComposedRemoteStream(id: string) {
  const entry = remoteStreamEntries.get(id)
  if (entry) {
    for (const track of entry.stream.getTracks()) {
      entry.stream.removeTrack(track)
    }
    remoteStreamEntries.delete(id)
  }
  useMediaStore.getState().removeRemoteStream(id)
}

/**
 * Escolhe, para cada jogador remoto, o vídeo que entra no MediaStream:
 * tela quando ele está compartilhando E está por perto; senão câmera.
 * O áudio remoto fica sempre presente (o `RemoteAudio` aplica o mute de
 * proximidade sem recriar o elemento).
 */
function recomposeRemoteStream(id: string) {
  const { players, connections, selfId } = useGameStore.getState()
  const player = players[id]
  const bucket = remoteMedia.get(id)

  if (!player || id === selfId || !bucket) {
    removeComposedRemoteStream(id)
    return
  }

  const audioSource =
    bucket.audio &&
    bucket.audio.mediaStreamTrack.readyState === 'live'
      ? bucket.audio.mediaStreamTrack
      : null

  const nearby = connections.some((connection) => connection.id === id)
  const screenSource =
    player.screenOn &&
    nearby &&
    bucket.screen &&
    bucket.screen.mediaStreamTrack.readyState === 'live'
      ? bucket.screen.mediaStreamTrack
      : null
  const cameraSource =
    bucket.camera && bucket.camera.mediaStreamTrack.readyState === 'live'
      ? bucket.camera.mediaStreamTrack
      : null
  const videoSource = screenSource ?? cameraSource

  if (!audioSource && !videoSource) {
    removeComposedRemoteStream(id)
    return
  }

  let entry = remoteStreamEntries.get(id)
  if (!entry) {
    entry = {
      stream: new MediaStream(),
      audioTrack: null,
      videoTrack: null,
    }
    remoteStreamEntries.set(id, entry)
  }

  if (entry.audioTrack !== audioSource) {
    if (entry.audioTrack) entry.stream.removeTrack(entry.audioTrack)
    if (audioSource) entry.stream.addTrack(audioSource)
    entry.audioTrack = audioSource
  }

  if (entry.videoTrack !== videoSource) {
    if (entry.videoTrack) entry.stream.removeTrack(entry.videoTrack)
    if (videoSource) entry.stream.addTrack(videoSource)
    entry.videoTrack = videoSource
  }

  useMediaStore.getState().setRemoteStream(id, entry.stream)
}

function recomposeAllRemoteStreams() {
  const ids = new Set<string>([
    ...remoteMedia.keys(),
    ...remoteStreamEntries.keys(),
    ...Object.keys(useMediaStore.getState().remoteStreams),
  ])
  for (const id of ids) recomposeRemoteStream(id)
}

/** Captura tracks já assinadas no momento em que a sala fica conectada. */
function syncExistingRemoteTracks(room: Room) {
  for (const participant of room.remoteParticipants.values()) {
    for (const publication of participant.trackPublications.values()) {
      const track = publication.track
      if (track) handleTrackSubscribed(track, publication, participant)
    }
  }
}

function attachRoomListeners(room: Room) {
  const onTrackSubscribed = (
    track: RemoteTrack,
    publication: RemoteTrackPublication,
    participant: RemoteParticipant
  ) => {
    if (livekitRoom !== room) return
    handleTrackSubscribed(track, publication, participant)
  }

  const onTrackUnsubscribed = (
    track: RemoteTrack,
    publication: RemoteTrackPublication,
    participant: RemoteParticipant
  ) => {
    if (livekitRoom !== room) return
    handleTrackUnsubscribed(track, publication, participant)
  }

  const onParticipantDisconnected = (participant: RemoteParticipant) => {
    if (livekitRoom !== room) return
    handleParticipantDisconnected(participant)
  }

  const onReconnecting = () => {
    if (livekitRoom !== room) return
    livekitConnected = false
  }

  const onReconnected = () => {
    if (livekitRoom !== room) return
    livekitConnected = true
    syncExistingRemoteTracks(room)
    recomposeAllRemoteStreams()
    void syncLocalPublishing()
  }

  const onDisconnected = () => {
    if (livekitRoom !== room) return
    closeLiveKitConnection(false)
  }

  room.on(RoomEvent.TrackSubscribed, onTrackSubscribed)
  room.on(RoomEvent.TrackUnsubscribed, onTrackUnsubscribed)
  room.on(RoomEvent.ParticipantDisconnected, onParticipantDisconnected)
  room.on(RoomEvent.Reconnecting, onReconnecting)
  room.on(RoomEvent.Reconnected, onReconnected)
  room.on(RoomEvent.Disconnected, onDisconnected)

  roomHandlerCleanup = () => {
    room.off(RoomEvent.TrackSubscribed, onTrackSubscribed)
    room.off(RoomEvent.TrackUnsubscribed, onTrackUnsubscribed)
    room.off(RoomEvent.ParticipantDisconnected, onParticipantDisconnected)
    room.off(RoomEvent.Reconnecting, onReconnecting)
    room.off(RoomEvent.Reconnected, onReconnected)
    room.off(RoomEvent.Disconnected, onDisconnected)
  }
}

/**
 * Fecha a sala LiveKit e limpa todo o estado de mídia remota.
 * `stopTracks = false` mantém a captura local viva (usado em reconexões);
 * `stopTracks = true` encerra tudo (usado no teardown da tela do jogo).
 */
function closeLiveKitConnection(stopTracks: boolean) {
  connectionGeneration += 1
  livekitConnecting = null
  livekitConnected = false
  connectedIdentity = null

  const room = livekitRoom
  livekitRoom = null

  publishedAudio = null
  publishedCamera = null
  publishedScreen = null

  if (roomHandlerCleanup) {
    roomHandlerCleanup()
    roomHandlerCleanup = null
  }

  remoteMedia.clear()
  const streamIds = new Set<string>([
    ...remoteStreamEntries.keys(),
    ...Object.keys(useMediaStore.getState().remoteStreams),
  ])
  for (const id of streamIds) removeComposedRemoteStream(id)

  if (room) {
    const task = (async () => {
      try {
        await room.disconnect(stopTracks)
      } catch (error) {
        console.warn('[livekit] falha ao desconectar:', error)
      }
      try {
        await room.dispose()
      } catch (error) {
        console.warn('[livekit] falha ao liberar sala:', error)
      }
    })()
    livekitClosePromise = livekitClosePromise.then(() => task)
  }
}

/**
 * Garante uma sala LiveKit conectada para o `selfId` atual.
 * Pede o token ao Colyseus e conecta com autoSubscribe.
 */
function ensureLiveKitConnection(): Promise<Room | null> {
  const state = useGameStore.getState()
  const selfId = state.selfId
  if (state.status !== 'online' || !selfId) return Promise.resolve(null)

  if (livekitRoom && livekitConnected && connectedIdentity === selfId) {
    void syncLocalPublishing()
    return Promise.resolve(livekitRoom)
  }

  if (livekitRoom && connectedIdentity !== selfId) {
    closeLiveKitConnection(false)
  }

  if (livekitConnecting) return livekitConnecting

  const generation = ++connectionGeneration
  const attempt: { promise: Promise<Room | null> | null } = { promise: null }

  const promise = (async (): Promise<Room | null> => {
    try {
      await livekitClosePromise
      if (generation !== connectionGeneration) return null

      const current = useGameStore.getState()
      if (current.status !== 'online' || current.selfId !== selfId) return null

      let response: RtcTokenResponse
      try {
        response = await socket.request<RtcTokenResponse>(
          'rtc:token',
          {},
          10000
        )
      } catch (error) {
        if (generation === connectionGeneration) {
          console.warn('[livekit] não foi possível obter token:', error)
        }
        return null
      }

      if (generation !== connectionGeneration) return null
      if (!response?.ok || !response.url || !response.token) {
        console.warn(
          '[livekit] token recusado:',
          response?.error ?? 'resposta inválida'
        )
        return null
      }

      const latest = useGameStore.getState()
      if (latest.status !== 'online' || latest.selfId !== selfId) return null

      const room = new Room()
      livekitRoom = room
      connectedIdentity = selfId
      livekitConnected = false
      attachRoomListeners(room)

      try {
        await room.connect(response.url, response.token, {
          autoSubscribe: true,
        })
      } catch (error) {
        console.warn('[livekit] falha ao conectar:', error)
        if (livekitRoom === room) closeLiveKitConnection(false)
        return null
      }

      if (livekitRoom !== room) return null

      livekitConnected = true
      syncExistingRemoteTracks(room)
      recomposeAllRemoteStreams()
      void syncLocalPublishing()
      return room
    } finally {
      if (livekitConnecting === attempt.promise) {
        livekitConnecting = null
      }
    }
  })()

  attempt.promise = promise
  livekitConnecting = promise
  return promise
}

/**
 * Alinha a sessão LiveKit com a lista de jogadores atual.
 * As tracks remotas entram via eventos do próprio LiveKit; aqui garantimos a
 * conexão e recompomos os MediaStreams (tela/câmera conforme proximidade).
 */
export function syncPeers() {
  const { status, selfId } = useGameStore.getState()
  if (status !== 'online' || !selfId) return

  void ensureLiveKitConnection()
  recomposeAllRemoteStreams()
}

// ---------------------------------------------------------------------------
// Compartilhamento de tela
// ---------------------------------------------------------------------------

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
        // O LiveKit também detecta o fim da track ScreenShare e a despublica.
        if (publishedScreen && publishedScreen.mediaStreamTrack === track) {
          publishedScreen = null
        }
        if (screenTrack === track) void setScreenEnabled(false)
      })

      useGameStore.getState().setScreenOn(true)
      useMediaStore.getState().setScreenStream(stream)
      useMediaStore.getState().setError(null)
      void syncLocalPublishing()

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

  // Parar compartilhamento: encerra a track publicada e devolve a câmera.
  const stream = screenStream
  screenStream = null
  screenTrack = null

  useGameStore.getState().setScreenOn(false)
  useMediaStore.getState().setScreenStream(null)
  void syncLocalPublishing()

  if (stream) {
    for (const track of stream.getTracks()) {
      if (track.readyState === 'live') track.stop()
    }
  }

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
  void syncLocalPublishing()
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
    // Encerra a faixa de vídeo para apagar a luz física da câmera e
    // despublica a track no LiveKit (a tela continua em track separada).
    stopCameraTracks()
  }

  applyLocalMediaState()
  void syncLocalPublishing()
  const store = useGameStore.getState()
  sendMediaState(store.micOn, store.camOn, store.screenOn)
}

/**
 * Liga/desliga a redução de ruído do microfone local em tempo real.
 *
 * `applyConstraints` reconfigura a faixa já capturada, sem parar a
 * transmissão. A preferência também fica salva e é usada na próxima captura
 * (inclusive no fallback de áudio sem câmera).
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
          '[livekit] não foi possível alterar a redução de ruído do navegador:',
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
    livekit: livekitRoom
      ? {
          state: livekitRoom.state,
          connected: livekitConnected,
          identity: connectedIdentity,
          room: livekitRoom.name,
          published: {
            audio: publishedAudio?.mediaStreamTrack.readyState ?? null,
            camera: publishedCamera?.mediaStreamTrack.readyState ?? null,
            screen: publishedScreen?.mediaStreamTrack.readyState ?? null,
          },
          remoteParticipants: [...livekitRoom.remoteParticipants.values()].map(
            (participant) => ({
              id: participant.identity,
              tracks: [...participant.trackPublications.values()].map(
                (publication) => ({
                  sid: publication.trackSid,
                  source: publication.source,
                  subscribed: publication.isSubscribed,
                  muted: publication.isMuted,
                })
              ),
            })
          ),
        }
      : null,
    remoteStreams: [...remoteStreamEntries.entries()].map(([id, entry]) => ({
      id,
      audio: entry.audioTrack?.readyState ?? null,
      video: entry.videoTrack?.readyState ?? null,
    })),
  }
}

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------

/** Para as faixas locais e fecha tudo (ao desmontar a tela do jogo). */
export function teardownMedia() {
  closeLiveKitConnection(true)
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

/** Fecha a sessão de mídia (compatibilidade com o contrato anterior). */
export function closeAllPeers() {
  closeLiveKitConnection(false)
}

/**
 * Registra os listeners de ciclo de vida da sala uma única vez.
 * Retorna uma função de limpeza.
 */
export function startWebRTC() {
  const onConnect = () => {
    void ensureLocalMedia().then(() => {
      if (useGameStore.getState().status !== 'online') return
      syncPeers()
    })
  }

  const onDisconnect = () => {
    closeLiveKitConnection(false)
  }

  socket.on('disconnect', onDisconnect)
  socket.on('connect', onConnect)

  // Sempre que a lista de IDs mudar (entrou/saiu/reconectou), realinha as
  // sessões. Comparamos apenas os ids porque posições/mídia mudam a 15 Hz.
  const idsSignature = (players: Record<string, unknown>) =>
    Object.keys(players).sort().join('|')
  const screenSignature = (players: Record<string, { screenOn?: boolean }>) =>
    Object.keys(players)
      .filter((id) => players[id]?.screenOn)
      .sort()
      .join('|')

  let lastIds = idsSignature(useGameStore.getState().players)
  let lastScreens = screenSignature(useGameStore.getState().players)

  const unsubscribe = useGameStore.subscribe((state, previous) => {
    // Mudou quem está por perto: reavalia quem recebe a tela compartilhada.
    if (state.connections !== previous.connections) {
      recomposeAllRemoteStreams()
    }

    if (state.status !== previous.status) {
      lastIds = idsSignature(state.players)
      lastScreens = screenSignature(state.players)
      if (state.status === 'online') {
        syncPeers()
      } else {
        closeLiveKitConnection(false)
      }
      return
    }

    const ids = idsSignature(state.players)
    const screens = screenSignature(state.players)
    if (ids !== lastIds || screens !== lastScreens) {
      lastIds = ids
      lastScreens = screens
      syncPeers()
      recomposeAllRemoteStreams()
    }
  })

  // A tela do jogo pode montar depois do `init` já ter mudado o status.
  if (useGameStore.getState().status === 'online') {
    syncPeers()
  }

  return () => {
    unsubscribe()
    socket.off('disconnect', onDisconnect)
    socket.off('connect', onConnect)
  }
}
