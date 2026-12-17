// Páginas a las que Stripe devuelve al COMPRADOR de entradas (/purchase/*):
// logo, un mensaje claro y «Abrir NightVibe» (esquema nightvibe:// de la app).
// Sin menú del club ni datos técnicos.
import AuthCard from '@/components/AuthCard';

export const APP_URL = 'nightvibe://';

export default function PurchaseResult({ tone = 'ok', title, children, showOpenApp = true }) {
  return (
    <AuthCard label={title}>
      <div className="nv-purchase">
        <div className={`nv-purchase-icon is-${tone}`} aria-hidden="true">
          {tone === 'ok' ? '✓' : tone === 'wait' ? <span className="nv-btn-spinner" /> : '×'}
        </div>
        <h1 className="nv-auth-title">{title}</h1>
        {children ? <div className="nv-purchase-text">{children}</div> : null}
        {showOpenApp && (
          <>
            <a className="nv-btn nv-btn-primary nv-btn-block" href={APP_URL}>Abrir NightVibe</a>
            <p className="nv-small nv-muted" style={{ margin: 0 }}>
              Si el botón no hace nada, abre la app NightVibe desde tu móvil.
            </p>
          </>
        )}
      </div>
    </AuthCard>
  );
}
