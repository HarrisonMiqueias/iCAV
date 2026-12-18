import { useProximity } from '../hooks/useProximity'
import { RemoteAudioMixer } from '../media/RemoteAudio'
import { useWebRTC } from '../media/useWebRTC'
import { AltitudeBackdrop } from '../scene/AltitudeBackdrop'
import { GameCanvas } from '../scene/GameCanvas'
import { BottomBar } from './BottomBar'
import { BattleshipLayer } from './BattleshipLayer'
import { CallNotice } from './CallNotice'
import { CameraDock } from './CameraDock'
import { ChatPanel } from './ChatPanel'
import { ConnectionsPanel } from './ConnectionsPanel'
import { MediaNotice } from './MediaNotice'
import { RoomHud } from './RoomHud'
import { ScreenShareOverlay } from './ScreenShareOverlay'
import { SeatHint } from './SeatHint'

/**
 * Tela principal do jogo: canvas 3D + camadas de interface.
 * A proximidade é calculada aqui (enquanto a sessão está online) e o WebRTC
 * é ligado/desligado junto com esta tela.
 */
export function GameView() {
  useProximity()
  useWebRTC()

  return (
    <div className="absolute inset-0">
      {/* Céu em alta altitude atrás do piso (o canvas é transparente). */}
      <AltitudeBackdrop />
      <GameCanvas />
      <RoomHud />
      <CallNotice />
      <SeatHint />
      <ConnectionsPanel />
      <CameraDock />
      <BottomBar />
      <ChatPanel />
      <MediaNotice />
      {/* Tela compartilhada ampliada (só quem está por perto recebe). */}
      <ScreenShareOverlay />
      {/* Batalha Naval: convites, tabuleiro e partida em andamento. */}
      <BattleshipLayer />
      {/* Elementos <audio> invisíveis: som dos jogadores remotos. */}
      <RemoteAudioMixer />
    </div>
  )
}
