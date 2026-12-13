interface LogoProps {
  className?: string
}

/**
 * Marca do EchoCAV: mesinha isométrica com notebook, a mesma arte do favicon.
 * O arquivo fica em `public/favicon.svg` para ser compartilhado com a aba do
 * navegador (uma única fonte de verdade para a identidade visual).
 */
export function Logo({ className = 'h-10 w-10' }: LogoProps) {
  return (
    <img
      src="/favicon.svg"
      alt=""
      draggable={false}
      className={`shrink-0 select-none drop-shadow-[0_6px_12px_rgba(245,158,11,0.35)] ${className}`}
    />
  )
}
