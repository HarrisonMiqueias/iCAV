/**
 * ============================================================================
 *  iCAV — OfficeRoom (Colyseus 0.18)
 * ============================================================================
 *  Uma instância por sala fixa (`itarget` e `convidados`). Mantém:
 *   - estado autoritativo no schema sincronizado (`OfficeState`);
 *   - todas as regras de jogo (movimento, assento, soco, bolo, aceno,
 *     mídia, force-mute e chat);
 *   - emissão dos eventos legados (`init`, `player:*`, `chat:message`)
 *     como mensagens do room, preservando o contrato da UI;
 *   - emissão de tokens LiveKit (`rtc:token`) para o SFU de áudio/vídeo/tela.
 *
 *  Reconexão: o Colyseus reserva o assento por `DISCONNECT_GRACE_SECONDS`
 *  via `allowReconnection`. Se a página continuar viva mas o SDK desistir,
 *  o cliente reenvia `clientId` no próximo join e o assento é retomado com
 *  troca atômica de id (`player:rejoined`), sem anunciar no chat.
 * ============================================================================
 */

import { randomUUID } from 'node:crypto'
import { Room, ServerError, ErrorCode, CloseCode } from '@colyseus/core'
import { AccessToken } from 'livekit-server-sdk'
import { OfficeState, Player, Poop } from './state.js'
import {
  FLOOR_HALF,
  ROOMS,
  CHAT_COOLDOWN_MS,
  WAVE_COOLDOWN_MS,
  KNOCK_DURATION_MS,
  HIT_COOLDOWN_MS,
  HIT_RANGE,
  POOP_DURATION_MS,
  POOP_COOLDOWN_MS,
  POOP_OFFSET,
  DISCONNECT_GRACE_SECONDS,
  safeNumber,
  clamp,
  sanitizeName,
  resolveRoom,
  roomPasswordOk,
  sanitizeClientId,
  sanitizeSeatId,
  pickColor,
  pickSpawn,
} from './rules.js'

// ---------------------------------------------------------------------------
// Configuração do LiveKit (lida do ambiente; padrões do `livekit-server --dev`)
// ---------------------------------------------------------------------------
export const LIVEKIT_URL =
  process.env.LIVEKIT_URL?.trim() || 'ws://localhost:7880'
export const LIVEKIT_API_KEY =
  process.env.LIVEKIT_API_KEY?.trim() || 'devkey'
export const LIVEKIT_API_SECRET =
  process.env.LIVEKIT_API_SECRET?.trim() || 'secret'

/** Nome isolado da sala no LiveKit (uma por sala fixa do jogo). */
function livekitRoomName(roomName) {
  return `icav-${roomName}`
}

export class OfficeRoom extends Room {
  /** Limite de jogadores por sala. */
  maxClients = 24

  /**
   * Salas fixas: não são descartadas quando o último jogador sai, preservando
   * o estado do servidor para a próxima entrada.
   */
  autoDispose = false

  /** Taxa de patches do schema (20 Hz, suficiente para posições). */
  patchRate = 50

  onCreate() {
    this.state = new OfficeState()

    /** @type {Map<string, {clientId: string, lastHitAt: number, lastPoopAt: number, lastCallAt: number, lastForceMuteAt: number, lastChatAt: number, waitingReconnect: boolean}>} */
    this.meta = new Map()
    this.poopTimers = new Map()
    this.pendingAnnouncements = new Map()

    this.registerMessageHandlers()

    console.log(`[room] criada "${this.roomName}" (roomId=${this.roomId})`)
  }

  onDispose() {
    for (const timer of this.poopTimers.values()) clearTimeout(timer)
    this.poopTimers.clear()
    this.pendingAnnouncements.clear()
    this.meta.clear()
  }

  // -------------------------------------------------------------------------
  // Helpers de estado / emissão
  // -------------------------------------------------------------------------

  playersInRoom() {
    return [...this.state.players.values()]
  }

  publicPlayer(player) {
    const knockedMs = Math.max(0, (player.knockedUntil ?? 0) - Date.now())
    return {
      id: player.id,
      name: player.name,
      color: player.color,
      gender: player.gender === 'female' ? 'female' : 'male',
      x: player.x,
      z: player.z,
      rotation: player.rotation,
      micOn: player.micOn,
      camOn: player.camOn,
      screenOn: player.screenOn,
      seatId: player.seatId || null,
      knocked: knockedMs > 0,
      knockedMs,
    }
  }

  publicPoops() {
    const now = Date.now()
    return [...this.state.poops.values()]
      .filter((poop) => poop.expiresAt > now)
      .map((poop) => ({
        id: poop.id,
        x: poop.x,
        z: poop.z,
        by: poop.by,
        remainingMs: poop.expiresAt - now,
      }))
  }

  systemMessage(text) {
    return {
      id: randomUUID(),
      system: true,
      name: 'Sistema',
      text,
      ts: Date.now(),
    }
  }

  broadcastSystem(text) {
    this.broadcast('chat:message', this.systemMessage(text))
  }

  sendToPlayer(sessionId, type, payload) {
    this.clients.get(sessionId)?.send(type, payload)
  }

  broadcastExcept(sessionId, type, payload) {
    for (const client of this.clients) {
      if (client.sessionId === sessionId) continue
      client.send(type, payload)
    }
  }

  sendInit(client) {
    const player = this.state.players.get(client.sessionId)
    if (!player) return
    client.send('init', {
      self: this.publicPlayer(player),
      players: this.playersInRoom().map((p) => this.publicPlayer(p)),
      poops: this.publicPoops(),
      room: this.roomName,
    })
  }

  // -------------------------------------------------------------------------
  // Ciclo de vida dos jogadores
  // -------------------------------------------------------------------------

  findResumablePlayer(clientId, name) {
    if (clientId) {
      for (const [id, meta] of this.meta.entries()) {
        if (meta.clientId === clientId && this.state.players.has(id)) {
          return this.state.players.get(id)
        }
      }
      return null
    }

    const candidates = [...this.state.players.values()].filter((player) => {
      const meta = this.meta.get(player.id)
      return player.name === name && meta?.waitingReconnect === true
    })
    return candidates.length === 1 ? candidates[0] : null
  }

  async onJoin(client, options = {}) {
    const roomId = this.roomName
    if (!ROOMS[roomId]) {
      throw new ServerError(
        ErrorCode.MATCHMAKE_NO_HANDLER,
        'Sala não encontrada. Escolha Itarget ou Convidados.'
      )
    }

    if (options?.room != null && options.room !== '') {
      const requested = resolveRoom(options.room)
      if (requested !== roomId) {
        throw new ServerError(
          ErrorCode.AUTH_FAILED,
          'Sala não encontrada. Escolha Itarget ou Convidados.'
        )
      }
    }

    if (!roomPasswordOk(roomId, options?.password)) {
      throw new ServerError(ErrorCode.AUTH_FAILED, 'Senha da sala incorreta.')
    }

    const name = sanitizeName(options?.name)
    const clientId = sanitizeClientId(options?.clientId)

    // Reconexão da mesma página: reaproveita o assento, mantém cor/posição e
    // não anuncia nada no chat.
    const resumable = this.findResumablePlayer(clientId, name)
    if (resumable) {
      const previousId = resumable.id

      const prevMeta = this.meta.get(previousId) ?? { clientId: '' }
      this.state.players.delete(previousId)
      this.meta.delete(previousId)
      this.pendingAnnouncements.delete(previousId)

      let gender = resumable.gender
      if (options?.gender === 'female' || options?.gender === 'male') {
        gender = options.gender
      }

      // O cliente envia a posição atual para não "teleportar" no retorno.
      let x = resumable.x
      let z = resumable.z
      let rotation = resumable.rotation
      const resume = options?.resume
      if (
        resume != null &&
        Number.isFinite(Number(resume.x)) &&
        Number.isFinite(Number(resume.z))
      ) {
        x = clamp(Number(resume.x), -FLOOR_HALF, FLOOR_HALF)
        z = clamp(Number(resume.z), -FLOOR_HALF, FLOOR_HALF)
        rotation = safeNumber(resume.rotation, rotation)
      }

      let seatId = resumable.seatId || ''
      if (resume && 'seatId' in resume) {
        seatId = sanitizeSeatId(resume.seatId)
      }

      const next = new Player({
        id: client.sessionId,
        name,
        color: resumable.color,
        gender,
        x,
        z,
        rotation,
        micOn:
          typeof options?.micOn === 'boolean'
            ? options.micOn
            : resumable.micOn,
        camOn:
          typeof options?.camOn === 'boolean' ? options.camOn : resumable.camOn,
        screenOn:
          typeof options?.screenOn === 'boolean'
            ? options.screenOn
            : resumable.screenOn,
        seatId,
        knockedUntil: resumable.knockedUntil ?? 0,
      })

      this.state.players.set(client.sessionId, next)
      this.meta.set(client.sessionId, {
        ...prevMeta,
        clientId: clientId || prevMeta.clientId || '',
        waitingReconnect: false,
      })

      // Os demais da sala trocam o id antigo pelo novo, sem mensagens.
      this.broadcastExcept(client.sessionId, 'player:rejoined', {
        previousId,
        player: this.publicPlayer(next),
      })

      console.log(
        `[resume] ${name} (${previousId} -> ${client.sessionId}) sala=${roomId}`
      )
      return
    }

    // Jogador novo.
    const existingPlayers = this.playersInRoom()
    const spawn = pickSpawn(existingPlayers)
    const resume = options?.resume
    const canResume =
      resume != null &&
      Number.isFinite(Number(resume.x)) &&
      Number.isFinite(Number(resume.z))
    const gender = options?.gender === 'female' ? 'female' : 'male'

    const player = new Player({
      id: client.sessionId,
      name,
      color: pickColor(existingPlayers),
      gender,
      x: canResume
        ? clamp(Number(resume.x), -FLOOR_HALF, FLOOR_HALF)
        : spawn.x,
      z: canResume
        ? clamp(Number(resume.z), -FLOOR_HALF, FLOOR_HALF)
        : spawn.z,
      rotation: canResume
        ? safeNumber(resume.rotation, Math.random() * Math.PI * 2)
        : Math.random() * Math.PI * 2,
      micOn: typeof options?.micOn === 'boolean' ? options.micOn : true,
      camOn: typeof options?.camOn === 'boolean' ? options.camOn : true,
      screenOn: typeof options?.screenOn === 'boolean' ? options.screenOn : false,
      seatId: canResume ? sanitizeSeatId(resume.seatId) : '',
      knockedUntil: 0,
    })

    this.state.players.set(client.sessionId, player)
    this.meta.set(client.sessionId, {
      clientId,
      lastHitAt: 0,
      lastPoopAt: 0,
      lastCallAt: 0,
      lastForceMuteAt: 0,
      lastChatAt: 0,
      waitingReconnect: false,
    })
    // A mensagem de entrada é anunciada quando o cliente pede o `init`
    // (`player:sync`), garantindo que ele já esteja ouvindo as mensagens.
    this.pendingAnnouncements.set(
      client.sessionId,
      `${player.name} entrou na sala`
    )

    this.broadcastExcept(client.sessionId, 'player:joined', {
      player: this.publicPlayer(player),
    })

    console.log(
      `[join] ${player.name} (${client.sessionId}) sala=${roomId} | jogadores: ${this.state.players.size}`
    )
  }

  async onLeave(client, code) {
    const id = client.sessionId
    if (!this.state.players.has(id)) return

    if (code === CloseCode.CONSENTED) {
      this.removePlayerNow(id, 'leave')
      return
    }

    // Queda inesperada: reserva o assento por um período de carência. Se o
    // cliente reconectar (mesmo sessionId), nada é anunciado no chat.
    const meta = this.meta.get(id)
    if (meta) meta.waitingReconnect = true

    let reconnected = false
    try {
      await this.allowReconnection(client, DISCONNECT_GRACE_SECONDS)
      reconnected = true
    } catch {
      reconnected = false
    }

    if (reconnected) {
      if (meta) meta.waitingReconnect = false
      return
    }

    this.removePlayerNow(id, String(code))
  }

  onReconnect(client) {
    const meta = this.meta.get(client.sessionId)
    if (meta) meta.waitingReconnect = false
    console.log(
      `[reconnect] ${this.state.players.get(client.sessionId)?.name ?? client.sessionId} sala=${this.roomName}`
    )
  }

  removePlayerNow(id, reason) {
    const player = this.state.players.get(id)
    if (!player) return

    this.state.players.delete(id)
    this.meta.delete(id)
    this.pendingAnnouncements.delete(id)

    this.broadcast('player:left', { id })
    this.broadcastSystem(`${player.name} saiu da sala`)

    console.log(
      `[leave] ${player.name} (${id}) sala=${this.roomName} motivo=${reason} | jogadores: ${this.state.players.size}`
    )
  }

  // -------------------------------------------------------------------------
  // Bolos no chão
  // -------------------------------------------------------------------------

  removePoopNow(id) {
    const poop = this.state.poops.get(id)
    if (!poop) return
    this.state.poops.delete(id)
    const timer = this.poopTimers.get(id)
    if (timer) {
      clearTimeout(timer)
      this.poopTimers.delete(id)
    }
    this.broadcast('poop:removed', { id })
  }

  // -------------------------------------------------------------------------
  // Handlers das mensagens
  // -------------------------------------------------------------------------

  registerMessageHandlers() {
    // -----------------------------------------------------------------------
    // SINCRONIZAÇÃO INICIAL
    // -----------------------------------------------------------------------
    this.onMessage('player:sync', (client) => {
      this.sendInit(client)
      const pending = this.pendingAnnouncements.get(client.sessionId)
      if (pending) {
        this.pendingAnnouncements.delete(client.sessionId)
        this.broadcastSystem(pending)
      }
    })

    // -----------------------------------------------------------------------
    // MOVIMENTO
    // -----------------------------------------------------------------------
    this.onMessage('player:move', (client, data) => {
      const player = this.state.players.get(client.sessionId)
      if (!player) return
      if (Date.now() < (player.knockedUntil ?? 0)) return // caído não anda

      player.x = clamp(safeNumber(data?.x, player.x), -FLOOR_HALF, FLOOR_HALF)
      player.z = clamp(safeNumber(data?.z, player.z), -FLOOR_HALF, FLOOR_HALF)
      player.rotation = safeNumber(data?.rotation, player.rotation)

      this.broadcastExcept(client.sessionId, 'player:moved', {
        id: player.id,
        x: player.x,
        z: player.z,
        rotation: player.rotation,
      })
    })

    // -----------------------------------------------------------------------
    // SENTAR / LEVANTAR
    // -----------------------------------------------------------------------
    this.onMessage('player:sit', (client, data) => {
      const player = this.state.players.get(client.sessionId)
      if (!player) return

      player.seatId = sanitizeSeatId(data?.seatId)
      player.x = clamp(safeNumber(data?.x, player.x), -FLOOR_HALF, FLOOR_HALF)
      player.z = clamp(safeNumber(data?.z, player.z), -FLOOR_HALF, FLOOR_HALF)
      player.rotation = safeNumber(data?.rotation, player.rotation)

      this.broadcastExcept(client.sessionId, 'player:seated', {
        id: player.id,
        seatId: player.seatId || null,
        x: player.x,
        z: player.z,
        rotation: player.rotation,
      })
    })

    // -----------------------------------------------------------------------
    // BATER EM OUTRO JOGADOR
    // -----------------------------------------------------------------------
    this.onMessage('player:hit', (client, payload) => {
      const player = this.state.players.get(client.sessionId)
      if (!player) return

      const targetId =
        typeof payload?.targetId === 'string' ? payload.targetId : ''
      if (!targetId || targetId === client.sessionId) return

      const target = this.state.players.get(targetId)
      if (!target) return

      const now = Date.now()
      const meta = this.meta.get(client.sessionId)
      if (now < (player.knockedUntil ?? 0)) return
      if (now - (meta?.lastHitAt ?? 0) < HIT_COOLDOWN_MS) return

      const distance = Math.hypot(target.x - player.x, target.z - player.z)
      if (distance > HIT_RANGE) return

      if (meta) meta.lastHitAt = now
      target.knockedUntil = now + KNOCK_DURATION_MS

      if (target.seatId) {
        target.seatId = ''
        this.broadcast('player:seated', {
          id: target.id,
          seatId: null,
          x: target.x,
          z: target.z,
          rotation: target.rotation,
        })
      }

      this.broadcast('player:knocked', {
        id: target.id,
        by: player.id,
        durationMs: KNOCK_DURATION_MS,
      })

      this.broadcastSystem(`${player.name} bateu em ${target.name} 🥊`)
    })

    // -----------------------------------------------------------------------
    // AGACHAR E DEFECAR (Shift + Y)
    // -----------------------------------------------------------------------
    this.onMessage('player:poop', (client) => {
      const player = this.state.players.get(client.sessionId)
      if (!player) return

      const now = Date.now()
      const meta = this.meta.get(client.sessionId)
      if (now < (player.knockedUntil ?? 0)) return
      if (now - (meta?.lastPoopAt ?? 0) < POOP_COOLDOWN_MS) return
      if (meta) meta.lastPoopAt = now

      if (player.seatId) {
        player.seatId = ''
        this.broadcast('player:seated', {
          id: player.id,
          seatId: null,
          x: player.x,
          z: player.z,
          rotation: player.rotation,
        })
      }

      const x = clamp(player.x + POOP_OFFSET, -FLOOR_HALF, FLOOR_HALF)
      const z = clamp(player.z + POOP_OFFSET, -FLOOR_HALF, FLOOR_HALF)
      const id = randomUUID()
      const expiresAt = now + POOP_DURATION_MS

      this.state.poops.set(
        id,
        new Poop({ id, x, z, by: player.id, expiresAt })
      )

      const timer = setTimeout(() => this.removePoopNow(id), POOP_DURATION_MS)
      this.poopTimers.set(id, timer)

      this.broadcast('player:pooped', {
        id: player.id,
        poopId: id,
        x,
        z,
        durationMs: POOP_DURATION_MS,
      })
    })

    // -----------------------------------------------------------------------
    // ACENAR / CHAMAR UM JOGADOR
    // -----------------------------------------------------------------------
    this.onMessage('player:call', (client, payload) => {
      const player = this.state.players.get(client.sessionId)
      if (!player) return

      const targetId =
        typeof payload?.targetId === 'string' ? payload.targetId : ''
      if (!targetId || targetId === client.sessionId) return

      const target = this.state.players.get(targetId)
      if (!target) return

      const now = Date.now()
      const meta = this.meta.get(client.sessionId)
      if (now - (meta?.lastCallAt ?? 0) < WAVE_COOLDOWN_MS) return
      if (meta) meta.lastCallAt = now

      this.broadcast('player:waved', {
        id: player.id,
        targetId: target.id,
      })
      this.sendToPlayer(target.id, 'player:called', {
        from: player.id,
        name: player.name,
        color: player.color,
      })

      this.broadcastSystem(
        `${player.name} acenou para ${target.name} 👋`
      )
    })

    // -----------------------------------------------------------------------
    // ESTADO DE MICROFONE / CÂMERA / TELA
    // -----------------------------------------------------------------------
    this.onMessage('player:media', (client, data) => {
      const player = this.state.players.get(client.sessionId)
      if (!player) return

      player.micOn = Boolean(data?.micOn)
      player.camOn = Boolean(data?.camOn)
      player.screenOn = Boolean(data?.screenOn)

      this.broadcastExcept(client.sessionId, 'player:media', {
        id: player.id,
        micOn: player.micOn,
        camOn: player.camOn,
        screenOn: player.screenOn,
      })
    })

    // -----------------------------------------------------------------------
    // SILENCIAR O MICROFONE DE OUTRO JOGADOR (para todos)
    // -----------------------------------------------------------------------
    this.onMessage('player:force-mute', (client, payload) => {
      const player = this.state.players.get(client.sessionId)
      if (!player) return

      const targetId =
        typeof payload?.targetId === 'string' ? payload.targetId : ''
      if (!targetId || targetId === client.sessionId) return

      const target = this.state.players.get(targetId)
      if (!target || !target.micOn) return

      const now = Date.now()
      const meta = this.meta.get(client.sessionId)
      if (now - (meta?.lastForceMuteAt ?? 0) < 400) return
      if (meta) meta.lastForceMuteAt = now

      target.micOn = false

      this.broadcast('player:media', {
        id: target.id,
        micOn: target.micOn,
        camOn: target.camOn,
        screenOn: target.screenOn,
      })

      // Só o cliente do alvo precisa parar a faixa de áudio local.
      this.sendToPlayer(target.id, 'player:force-mute', { by: player.name })

      this.broadcastSystem(
        `${player.name} silenciou o microfone de ${target.name}`
      )
    })

    // -----------------------------------------------------------------------
    // TOKEN LIVEKIT (áudio/vídeo/tela via SFU)
    // -----------------------------------------------------------------------
    this.onMessage('rtc:token', async (client) => {
      const player = this.state.players.get(client.sessionId)
      if (!player) {
        return { ok: false, error: 'Jogador não encontrado.' }
      }

      try {
        const token = new AccessToken(
          LIVEKIT_API_KEY,
          LIVEKIT_API_SECRET,
          {
            identity: client.sessionId,
            name: player.name,
            ttl: 6 * 60 * 60,
            metadata: JSON.stringify({
              room: this.roomName,
              color: player.color,
            }),
          }
        )
        token.addGrant({
          roomJoin: true,
          room: livekitRoomName(this.roomName),
          canPublish: true,
          canSubscribe: true,
        })
        const jwt = await token.toJwt()
        return {
          ok: true,
          url: LIVEKIT_URL,
          room: livekitRoomName(this.roomName),
          token: jwt,
        }
      } catch (error) {
        console.error('[livekit] falha ao gerar token:', error)
        return {
          ok: false,
          error: 'Não foi possível gerar o token de mídia.',
        }
      }
    })

    // -----------------------------------------------------------------------
    // CHAT DE TEXTO
    // -----------------------------------------------------------------------
    this.onMessage('chat:message', (client, payload) => {
      const player = this.state.players.get(client.sessionId)
      if (!player) return

      const now = Date.now()
      const meta = this.meta.get(client.sessionId)
      if (now - (meta?.lastChatAt ?? 0) < CHAT_COOLDOWN_MS) return
      if (meta) meta.lastChatAt = now

      const text = String(payload?.text ?? '')
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .trim()
        .slice(0, 300)

      if (!text) return

      this.broadcast('chat:message', {
        id: randomUUID(),
        playerId: player.id,
        name: player.name,
        color: player.color,
        text,
        ts: now,
      })
    })

    // -----------------------------------------------------------------------
    // SAIR EXPLICITAMENTE
    // -----------------------------------------------------------------------
    this.onMessage('player:leave', (client) => {
      const id = client.sessionId
      this.removePlayerNow(id, 'leave')
      client.leave(CloseCode.CONSENTED)
    })
  }
}
