/**
 * ============================================================================
 *  iCAV — Schema sincronizado das salas Colyseus
 * ============================================================================
 *  O estado autoritativo da sala vive aqui e é sincronizado por patches do
 *  Colyseus. Os eventos legados (`player:moved`, `init`, ...) continuam sendo
 *  emitidos como mensagens do room para manter o contrato da UI.
 * ============================================================================
 */

import { schema, t } from '@colyseus/schema'

/** Jogador (assento) na sala. */
export const Player = schema(
  {
    id: t.string(),
    name: t.string(),
    color: t.string(),
    gender: t.string(),
    x: t.number(),
    z: t.number(),
    rotation: t.number(),
    micOn: t.boolean(),
    camOn: t.boolean(),
    screenOn: t.boolean(),
    seatId: t.string(),
    knockedUntil: t.number(),
  },
  'Player'
)

/** Bolo deixado no chão por um jogador. */
export const Poop = schema(
  {
    id: t.string(),
    x: t.number(),
    z: t.number(),
    by: t.string(),
    expiresAt: t.number(),
  },
  'Poop'
)

/** Estado raiz de uma sala fixa (`itarget` ou `convidados`). */
export const OfficeState = schema(
  {
    players: t.map(Player),
    poops: t.map(Poop),
  },
  'OfficeState'
)
