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
        <div className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/80 bg-white/90 px-2.5 py-1 shadow-md shadow-stone-900/15 backdrop-blur-sm">
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
          />
          <span className="text-[11px] font-semibold leading-none text-stone-800">
            {name}
            {isSelf && (
              <span className="ml-1 font-normal text-stone-500">(você)</span>
            )}
          </span>
        </div>

        {(!micOn || !camOn) && (
          <div className="flex items-center gap-1">
            {!micOn && (
              <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] font-medium leading-none text-rose-700">
                mudo
              </span>
            )}
            {!camOn && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-medium leading-none text-amber-700">
                sem câmera
              </span>
            )}
          </div>
        )}
      </div>
    </Html>
  )
}
