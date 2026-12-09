/**
 * ============================================================================
 *  Fundo do escritório
 * ============================================================================
 *  Paisagem desfocada (montanhas ao entardecer) exibida atrás do piso 3D.
 *  O canvas do GameCanvas é transparente (`alpha: true`), então esta camada
 *  aparece ao redor do mapa sem bloquear cliques — ela tem `pointer-events:
 *  none` e fica sempre atrás dos elementos de interface.
 *
 *  O véu e a vinheta por cima servem para integrar a imagem à paleta quente
 *  do app e manter os painéis de vidro legíveis em qualquer resolução.
 * ============================================================================
 */
export function SceneBackdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* A imagem é maior que a tela (-inset) para o blur não revelar bordas. */}
      <div
        className="absolute -inset-[8%] bg-cover bg-center"
        style={{
          backgroundImage: "url('/backdrops/montanhas-dourado.svg')",
          filter: 'blur(6px) saturate(1.02)',
        }}
      />

      {/* Véu quente: clareia o topo e aprofunda um pouco a base. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(255, 244, 224, 0.22) 0%, rgba(255, 228, 196, 0.06) 45%, rgba(63, 45, 66, 0.24) 100%)',
        }}
      />

      {/* Vinheta suave nas bordas, onde ficam HUD, chat e barra inferior. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 48%, rgba(20, 14, 26, 0) 38%, rgba(38, 27, 46, 0.3) 100%)',
        }}
      />
    </div>
  )
}
