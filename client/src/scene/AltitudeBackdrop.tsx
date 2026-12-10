/**
 * ============================================================================
 *  Fundo de alta altitude
 * ============================================================================
 *  Céu azul profundo com um mar de nuvens desfocado, exibido atrás do piso 3D.
 *  O canvas do GameCanvas é transparente (`alpha: true`), então esta camada
 *  aparece ao redor do escritório e dá a sensação de que ele flutua nas
 *  alturas.
 *
 *  A camada tem `pointer-events: none`, então não interfere em cliques,
 *  câmera ou movimento. O véu e a vinheta azulada por cima mantêm os painéis
 *  de interface legíveis sobre o céu claro.
 * ============================================================================
 */
export function AltitudeBackdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* A imagem é maior que a tela (-inset) para o blur não revelar bordas. */}
      <div
        className="absolute -inset-[7%] bg-cover bg-center"
        style={{
          backgroundImage: "url('/backdrops/altitude.svg')",
          filter: 'blur(8px) saturate(1.03)',
        }}
      />

      {/* Véu azul: aprofunda o topo/base e mantém a interface legível. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(10, 32, 58, 0.3) 0%, rgba(20, 55, 88, 0.06) 34%, rgba(20, 55, 88, 0.02) 64%, rgba(10, 32, 58, 0.24) 100%)',
        }}
      />

      {/* Vinheta azulada nas bordas, onde ficam HUD, chat e barra inferior. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 46%, rgba(10, 30, 55, 0) 40%, rgba(8, 26, 48, 0.34) 100%)',
        }}
      />
    </div>
  )
}
