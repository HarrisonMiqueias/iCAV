import { useGameStore } from '../store'
import { LocalPlayer } from './LocalPlayer'
import { RemotePlayer } from './RemotePlayer'

/**
 * Monta um componente por jogador.
 *
 * Truque de performance: assinamos apenas a STRING de ids (primitivo), então
 * este componente só re-renderiza quando alguém entra/sai. As posições ficam
 * a cargo de cada jogador (cada `RemotePlayer` assina o próprio estado).
 */
export function Players() {
  const selfId = useGameStore((state) => state.selfId)
  const idsKey = useGameStore((state) => Object.keys(state.players).join('|'))
  const ids = idsKey ? idsKey.split('|') : []

  return (
    <>
      {ids.map((id) =>
        id === selfId ? (
          <LocalPlayer key={id} id={id} />
        ) : (
          <RemotePlayer key={id} id={id} />
        )
      )}
    </>
  )
}
