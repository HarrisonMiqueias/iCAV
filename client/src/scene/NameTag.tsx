import { Html } from '@react-three/drei'

interface NameTagProps {
  name: string
  color: string
  micOn: boolean
  camOn: boolean
  isSelf?: boolean
}

/**
 * Etiqueta flutuante acima da cabeça.
 *
 * Usamos o `Html` do drei (DOM sobre o canvas) em vez de texto 3D:
 *  - não depende de download de fonte (troika) em runtime;
 *  - fica sempre nítida, inclusive com zoom;
 *  - o CSS do Tailwind pode ser reutilizado.
 */
export function NameTag({ name, color, micOn, camOn, isSelf }: NameTagProps) {
  return (
    <Html
      position={[0, 2.18, 0]}
      center
      zIndexRange={[20, 0]}
      style={{ pointerEvents: 'none', userSelect: 'none' }}
    >
      <div className="flex flex-col items-center gap-1">
        <div className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-slate-950/85 px-2.5 py-1 shadow-lg shadow-black/40 backdrop-blur-sm">
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
          />
          <span className="text-[11px] font-semibold leading-none text-slate-100">
            {name}
            {isSelf && (
              <span className="ml-1 font-normal text-slate-400">(você)</span>
            )}
          </span>
        </div>

        {(!micOn || !camOn) && (
          <div className="flex items-center gap-1">
            {!micOn && (
              <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-medium leading-none text-rose-300">
                mudo
              </span>
            )}
            {!camOn && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-medium leading-none text-amber-300">
                sem câmera
              </span>
            )}
          </div>
        )}
      </div>
    </Html>
  )
}
