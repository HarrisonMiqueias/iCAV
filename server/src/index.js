/**
 * ============================================================================
 *  iCAV — Servidor de presença/multiplayer (Express + Colyseus 0.18 + LiveKit)
 * ============================================================================
 *  Responsabilidades:
 *   1. Subir um servidor HTTP (Express) para `/`, `/health` e rotas do
 *      matchmaking do Colyseus (na mesma porta).
 *   2. Anexar o `WebSocketTransport` do Colyseus ao mesmo `http.Server`.
 *   3. Definir as salas fixas `itarget` e `convidados` usando `OfficeRoom`
 *      (estado no schema, regras de jogo e emissão de tokens LiveKit).
 *   4. O áudio/vídeo/tela agora passa pelo LiveKit (SFU); o servidor emite
 *      tokens assinados via `LiveKit`/`AccessToken`.
 *
 *  Node 22+ é exigido pelo Colyseus 0.18.
 * ============================================================================
 */

import http from 'node:http'
import express from 'express'
import cors from 'cors'
import { Server, matchMaker } from '@colyseus/core'
import { WebSocketTransport } from '@colyseus/ws-transport'
import { OfficeRoom, LIVEKIT_URL } from './OfficeRoom.js'

const PORT = Number(process.env.PORT ?? 3001)

const httpServer = http.createServer()

const transport = new WebSocketTransport({
  server: httpServer,
  // Heartbeat tolerante: timeouts curtos derrubam conexões vivas em redes
  // móveis/instáveis e disparam reconexões em cascata.
  pingInterval: 25_000,
  pingMaxRetries: 10,
})

async function presenceStats() {
  try {
    const rooms = await matchMaker.query({})
    const players = rooms.reduce((sum, room) => sum + (room.clients ?? 0), 0)
    return { players, rooms: rooms.length }
  } catch {
    return { players: 0, rooms: 0 }
  }
}

const gameServer = new Server({
  transport,
  gracefullyShutdown: false,
  express: (app) => {
    // CORS liberado: no MVP o client roda em outra porta (Vite 5173).
    app.use(cors({ origin: '*' }))
    app.use(express.json())

    app.get('/', async (_req, res) => {
      const stats = await presenceStats()
      res.json({
        name: 'iCAV server',
        status: 'online',
        transport: 'colyseus',
        media: 'livekit',
        players: stats.players,
        rooms: stats.rooms,
        uptime: Math.round(process.uptime()),
      })
    })

    app.get('/health', async (_req, res) => {
      const stats = await presenceStats()
      res.json({
        ok: true,
        players: stats.players,
        rooms: stats.rooms,
        colyseus: true,
        livekit: true,
      })
    })
  },
})

// Salas fixas. `OfficeRoom.autoDispose = false` mantém as salas vivas mesmo
// quando ficam vazias.
gameServer.define('itarget', OfficeRoom)
gameServer.define('convidados', OfficeRoom)

await gameServer.listen(PORT)

console.log('')
console.log('  iCAV server')
console.log(`  HTTP/Colyseus (WS): http://localhost:${PORT}`)
console.log(`  Health check      : http://localhost:${PORT}/health`)
console.log(`  Salas fixas       : itarget, convidados`)
console.log(`  LiveKit (SFU)     : ${LIVEKIT_URL}`)
console.log('')

let shuttingDown = false
async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  console.log('\nEncerrando servidor...')
  try {
    await gameServer.gracefullyShutdown(false)
  } catch {
    /* segue para fechar o HTTP */
  }
  httpServer.close(() => process.exit(0))
  // Se algo travar (ex.: conexões keep-alive), garante a saída.
  setTimeout(() => process.exit(0), 3000).unref()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
