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
 *  Observação: usamos apenas STUN público. Em redes com NAT simétrico é
 *  necessário um servidor TURN para o áudio/vídeo atravessar; veja o README.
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

/** Momento da última tentativa de recuperar uma conexão que falhou. */
const lastRestart = new Map<string, number>()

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

// ---------------------------------------------------------------------------
// Captura local
// ---------------------------------------------------------------------------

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
  if (localStream) return Promise.resolve(localStream)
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
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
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

        // Sem webcam? Tenta apenas o microfone.
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        } catch {
          // Sem microfone? Tenta apenas a câmera.
          stream = await navigator.mediaDevices.getUserMedia({ video: true })
        }
      }

      localStream = stream
      useMediaStore.getState().setLocalStream(stream)
      useMediaStore.getState().setError(null)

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
}

/** Faixa de vídeo viva (a câmera pode ter sido encerrada para apagar o LED). */
function getLiveVideoTrack(): MediaStreamTrack | null {
  if (!localStream) return null
  for (const track of localStream.getVideoTracks()) {
    if (track.readyState === 'live') return track
  }
  return null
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

  // Envia nossas faixas locais (se já temos permissão).
  if (localStream) {
    for (const track of localStream.getTracks()) {
      const sender = pc.addTrack(track, localStream)
      if (track.kind === 'video') videoSenders.set(remoteId, sender)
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
    // O Firefox/Chrome entregam o MediaStream completo em `event.streams`.
    const stream = event.streams[0] ?? new MediaStream([event.track])
    useMediaStore.getState().setRemoteStream(remoteId, stream)
  }

  pc.onconnectionstatechange = () => {
    const state = pc.connectionState

    if (state === 'failed') {
      // Tenta recuperar uma vez a cada 5s (ex.: troca de rede).
      const now = Date.now()
      if (now - (lastRestart.get(remoteId) ?? 0) > 5000) {
        lastRestart.set(remoteId, now)
        try {
          pc.restartIce()
        } catch {
          /* ignorado */
        }
        if (isInitiator(remoteId)) {
          enqueue(remoteId, () => negotiate(remoteId, pc))
        }
      }
    }

    if (state === 'connected') {
      lastRestart.delete(remoteId)
    }
  }

  return pc
}

/** Fecha uma conexão e limpa o stream remoto associado. */
function closePeer(remoteId: string) {
  const pc = peers.get(remoteId)
  if (!pc) return

  pc.onicecandidate = null
  pc.ontrack = null
  pc.onconnectionstatechange = null

  try {
    pc.close()
  } catch {
    /* ignorado */
  }

  peers.delete(remoteId)
  pendingIce.delete(remoteId)
  signalQueues.delete(remoteId)
  lastRestart.delete(remoteId)
  videoSenders.delete(remoteId)
  useMediaStore.getState().removeRemoteStream(remoteId)
}

/** Fecha todas as conexões (usado em disconnect/reconexão). */
export function closeAllPeers() {
  for (const id of [...peers.keys()]) closePeer(id)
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

/** Cria a oferta (somente o iniciador). */
async function negotiate(remoteId: string, pc: RTCPeerConnection) {
  if (!isInitiator(remoteId)) return
  if (pc.signalingState !== 'stable') return
  if (pc.connectionState === 'connected') return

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
 * apareça sempre. O áudio remoto é que fica mudo fora da zona de proximidade
 * (ver `RemoteAudio`).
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
    socket.off('rtc:signal', onSignal)
    socket.off('disconnect', onDisconnect)
    socket.off('connect', onConnect)
  }
}
