/**
 * Som curto de "chamada" (dois toques suaves), gerado com Web Audio API.
 * Nenhum arquivo é baixado; o AudioContext é criado sob demanda e retomado
 * caso o navegador o tenha deixado suspenso.
 */

let callAudioContext: AudioContext | null = null

function getCallAudioContext(): AudioContext | null {
  if (callAudioContext) return callAudioContext

  if (typeof window === 'undefined') return null
  const AudioContextCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  if (!AudioContextCtor) return null

  try {
    callAudioContext = new AudioContextCtor({ latencyHint: 'interactive' })
    return callAudioContext
  } catch {
    return null
  }
}

function scheduleChime(context: AudioContext) {
  const notes = [
    { delay: 0, frequency: 880, duration: 0.16 },
    { delay: 0.2, frequency: 1174.66, duration: 0.26 },
  ]
  const start = context.currentTime + 0.02

  for (const note of notes) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const noteStart = start + note.delay
    const noteEnd = noteStart + note.duration

    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(note.frequency, noteStart)

    gain.gain.setValueAtTime(0.0001, noteStart)
    gain.gain.exponentialRampToValueAtTime(0.18, noteStart + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd)

    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(noteStart)
    oscillator.stop(noteEnd + 0.03)
  }
}

/** Toca o som de chamada no cliente que foi chamado. */
export function playCallSound() {
  const context = getCallAudioContext()
  if (!context) return

  const play = () => {
    if (context.state === 'closed') return
    scheduleChime(context)
  }

  if (context.state === 'suspended') {
    void context
      .resume()
      .then(play)
      .catch(() => {
        /* sem gesto do usuário: tenta novamente na próxima chamada */
      })
    return
  }

  play()
}
