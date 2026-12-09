/**
 * ============================================================================
 *  Fundo do escritório
 * ============================================================================
 *  Paisagem desfocada (floresta enevoada) exibida atrás do piso 3D.
 *  O canvas do GameCanvas é transparente (`alpha: true`), então esta camada
 *  aparece ao redor do mapa sem bloquear cliques — ela tem `pointer-events:
 *  none` e fica sempre atrás dos elementos de interface.
 *
 *  O véu e a vinheta por cima servem para integrar a imagem à paleta do app
 *  e manter os painéis de vidro legíveis em qualquer resolução.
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
          backgroundImage: "url('/backdrops/floresta-neblina.svg')",
          filter: 'blur(6px) saturate(1.02)',
        }}
      />

      {/* Véu suave: clareia o topo e aprofunda um pouco a base. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(250, 244, 220, 0.2) 0%, rgba(244, 236, 208, 0.04) 45%, rgba(43, 62, 48, 0.26) 100%)',
        }}
      />

      {/* Vinheta suave nas bordas, onde ficam HUD, chat e barra inferior. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 48%, rgba(18, 26, 20, 0) 38%, rgba(30, 44, 34, 0.32) 100%)',
        }}
      />
    </div>
  )
}
