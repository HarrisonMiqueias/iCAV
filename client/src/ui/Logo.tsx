interface LogoProps {
  className?: string
}

/** Marca do EchoCAV (quadrado com gradiente + "E"). */
export function Logo({ className = 'h-10 w-10' }: LogoProps) {
  return (
    <div
      className={`relative grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-400 via-orange-400 to-rose-400 shadow-lg shadow-amber-500/30 ${className}`}
    >
      <span className="text-lg font-black leading-none text-white">E</span>
      <span className="absolute inset-0 rounded-xl ring-1 ring-inset ring-white/30" />
    </div>
  )
}
