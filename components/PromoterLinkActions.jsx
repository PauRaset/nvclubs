'use client';

// Enlace público del promotor (siempre publicUrl del backend; nunca se
// construye con el código) con los botones "Copiar enlace" y "Enviar por WhatsApp".
import { toast } from '@/components/Toast';
import { copyText, whatsappUrl } from '@/lib/promoterUtils';

export default function PromoterLinkActions({ promoter }) {
  const url = promoter?.publicUrl || '';

  async function onCopy() {
    if (!url) return;
    if (await copyText(url)) toast.success(`Enlace de ${promoter.name} copiado.`);
    else toast.error('No se ha podido copiar el enlace. Cópialo a mano.');
  }

  if (!url) {
    return (
      <div className="nv-small nv-muted">
        Enlace no disponible todavía. Recarga la página en unos segundos.
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 8, minWidth: 0 }}>
      <a href={url} target="_blank" rel="noopener noreferrer" className="nv-link-accent nv-truncate nv-small" title={url}>
        {url}
      </a>
      <div className="nv-row" style={{ gap: 8 }}>
        <button type="button" className="nv-btn nv-btn-ghost" onClick={onCopy} style={{ minHeight: 40, padding: '0 14px' }}>
          Copiar enlace
        </button>
        <a
          href={whatsappUrl(promoter)}
          target="_blank"
          rel="noopener noreferrer"
          className="nv-btn nv-btn-ghost"
          style={{ minHeight: 40, padding: '0 14px' }}
          title={promoter?.phone ? `Enviar a ${promoter.phone}` : 'Elegirás el contacto en WhatsApp'}
        >
          Enviar por WhatsApp
        </a>
      </div>
    </div>
  );
}
