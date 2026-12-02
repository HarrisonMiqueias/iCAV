interface LogoProps {
  className?: string
}

/** Marca do EchoCAV (quadrado com gradiente + "E"). */
export function Logo({ className = 'h-10 w-10' }: LogoProps) {
  return (
    <div
      className={`relative grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-cyan-400 via-sky-400 to-violet-500 shadow-lg shadow-cyan-500/25 ${className}`}
    >
      <span className="text-lg font-black leading-none text-slate-950">E</span>
      <span className="absolute inset-0 rounded-xl ring-1 ring-inset ring-white/30" />
    </div>
  )
}
