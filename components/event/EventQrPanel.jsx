'use client';
// Pestaña QR de la ficha del evento: el mismo bloque que había en /events/[id]
// (GET /api/events/:id/qr, dibujo local, copiar, descargar y rotar).
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { toast, confirmDialog } from '@/components/Toast';
import { API_BASE } from '@/lib/apiBase';
import { apiJson } from '@/components/event/apiJson';

export default function EventQrPanel({ id }) {
  const [copied, setCopied] = useState(false);

  // QR del evento: llega de GET /api/events/:id/qr (solo dueño/manager) y se dibuja en local.
  // status: loading | ok | forbidden | error
  const [qr, setQr] = useState({ status: 'loading', qrToken: '', qrPayload: '', imageUrl: '', error: '' });
  const [rotating, setRotating] = useState(false);

  const qrPayload = qr.status === 'ok' ? qr.qrPayload : '';
  const qrImageUrl = qr.status === 'ok' ? qr.imageUrl : '';

  async function copyQrPayload() {
    if (!qrPayload) return;
    try {
      await navigator.clipboard.writeText(qrPayload);
      setCopied(true);
      toast.success('Payload del QR copiado.');
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {
      toast.error('No se pudo copiar el payload.');
    }
  }

  // Sin payload no hay QR: nunca se dibuja uno de relleno.
  async function qrStateFrom(data) {
    const qrPayload = data?.qrPayload || '';
    if (!qrPayload) throw new Error('El servidor no ha devuelto el QR del evento.');
    // PNG generado en el navegador: el token no se envía a ningún servicio externo.
    const imageUrl = await QRCode.toDataURL(qrPayload, { width: 840, margin: 2, errorCorrectionLevel: 'M' });
    return { status: 'ok', qrToken: data?.qrToken || '', qrPayload, imageUrl, error: '' };
  }

  function qrErrorState(e) {
    if (e?.status === 403) {
      return { status: 'forbidden', qrToken: '', qrPayload: '', imageUrl: '', error: 'No tienes permiso para ver el QR de este evento.' };
    }
    return { status: 'error', qrToken: '', qrPayload: '', imageUrl: '', error: e?.message || 'No se pudo cargar el QR.' };
  }

  async function loadQr(isCancelled = () => false) {
    if (!id) return;
    setQr({ status: 'loading', qrToken: '', qrPayload: '', imageUrl: '', error: '' });
    let next;
    try {
      const data = await apiJson(`${API_BASE}/api/events/${id}/qr`, { cache: 'no-store' });
      next = await qrStateFrom(data);
    } catch (e) {
      next = qrErrorState(e);
    }
    if (!isCancelled()) setQr(next);
  }

  async function rotateQr() {
    if (!id || rotating) return;
    const ok = await confirmDialog({
      title: 'Generar un QR nuevo',
      message:
        'El QR actual dejará de funcionar al instante. Si ya lo has impreso o compartido, tendrás que sustituirlo. ¿Seguro?',
      confirmText: 'Generar QR nuevo',
      danger: true,
    });
    if (!ok) return;
    setRotating(true);
    try {
      const data = await apiJson(`${API_BASE}/api/events/${id}/qr/rotate`, { method: 'POST', cache: 'no-store' });
      setQr(await qrStateFrom(data));
      setCopied(false);
      toast.success('QR nuevo generado. El anterior ya no funciona.');
    } catch (e) {
      if (e?.status === 403) toast.error('No tienes permiso para cambiar el QR de este evento.');
      else toast.error(e?.message || 'No se pudo generar el QR nuevo.');
      // Si la rotación llegó a aplicarse, el QR en pantalla podría ser el viejo: recargar.
      loadQr();
    } finally {
      setRotating(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    loadQr(() => cancelled);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const panelStyle = {
    background: 'var(--nv-surface)',
    border: '1px solid rgba(255,255,255,0.06)',
    borderRadius: 22,
    padding: 20,
    boxShadow: '0 14px 40px rgba(0,0,0,0.20)',
  };

  const primaryBtn = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    padding: '0 16px',
    borderRadius: 14,
    background: '#00e5ff',
    color: '#001018',
    fontWeight: 800,
    textDecoration: 'none',
    border: '1px solid #00d4eb',
    cursor: 'pointer',
    boxShadow: '0 12px 32px rgba(0,229,255,0.22)',
    whiteSpace: 'nowrap',
  };

  const ghostBtn = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    padding: '0 14px',
    borderRadius: 12,
    border: '1px solid rgba(255,255,255,0.12)',
    background: 'rgba(255,255,255,0.03)',
    color: '#e5e7eb',
    textDecoration: 'none',
    cursor: 'pointer',
    fontWeight: 700,
  };

  return (
    <section style={{ ...panelStyle, maxWidth: 560 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 900, letterSpacing: '-0.02em' }}>QR del evento</div>
          <div style={{ color: '#94a3b8', fontSize: 14, marginTop: 6, lineHeight: 1.6 }}>
            Este QR ya queda preparado para descargar, imprimir o usarlo como base en misiones y accesos.
          </div>
        </div>
      </div>

      <div
        style={{
          padding: 16,
          borderRadius: 18,
          background: 'linear-gradient(135deg, rgba(255,255,255,0.03), rgba(0,229,255,0.05))',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'grid',
          gap: 14,
        }}
      >
        <div
          style={{
            width: '100%',
            aspectRatio: '1 / 1',
            borderRadius: 18,
            background: '#fff',
            overflow: 'hidden',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {qrImageUrl ? (
            <img src={qrImageUrl} alt="QR evento" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          ) : qr.status === 'loading' ? (
            <div style={{ color: '#111827', fontWeight: 700 }}>Cargando QR…</div>
          ) : (
            <div style={{ color: '#991b1b', fontWeight: 700, padding: 20, textAlign: 'center', lineHeight: 1.5 }}>
              {qr.error}
              {qr.status === 'error' && (
                <div style={{ marginTop: 12 }}>
                  <button type="button" onClick={() => loadQr()} style={{ ...ghostBtn, color: '#111827', borderColor: 'rgba(0,0,0,0.2)' }}>
                    Reintentar
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div>
          <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Token QR</div>
          <div style={{ color: '#e5e7eb', fontSize: 13, lineHeight: 1.55, wordBreak: 'break-all' }}>
            {qr.status === 'ok' ? qr.qrToken || '—' : qr.status === 'loading' ? 'Cargando…' : 'No disponible'}
          </div>
        </div>

        <div>
          <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Payload actual</div>
          <div style={{ color: '#cbd5e1', fontSize: 13, lineHeight: 1.55, wordBreak: 'break-all' }}>
            {qrPayload || (qr.status === 'loading' ? 'Cargando…' : 'No disponible')}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <button
            type="button"
            onClick={copyQrPayload}
            disabled={!qrPayload}
            style={{ ...ghostBtn, opacity: qrPayload ? 1 : 0.45, cursor: qrPayload ? 'pointer' : 'not-allowed' }}
          >
            {copied ? 'Copiado' : 'Copiar payload'}
          </button>
          <a
            href={qrImageUrl || undefined}
            download={`nightvibe-qr-${id}.png`}
            aria-disabled={!qrImageUrl}
            style={{
              ...primaryBtn,
              opacity: qrImageUrl ? 1 : 0.45,
              pointerEvents: qrImageUrl ? 'auto' : 'none',
            }}
          >
            Descargar QR
          </a>
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 14,
            background: 'rgba(0,229,255,0.06)',
            border: '1px solid rgba(0,229,255,0.12)',
            color: '#cbd5e1',
            fontSize: 13,
            lineHeight: 1.55,
          }}
        >
          Este QR se dibuja en tu navegador: el <strong>qrToken</strong> no se envía a ningún servicio externo.
          Si el QR se ha compartido donde no debía, genera uno nuevo: el anterior dejará de funcionar al instante.
        </div>

        {qr.status !== 'forbidden' && (
          <button
            type="button"
            onClick={rotateQr}
            disabled={rotating || qr.status === 'loading'}
            style={{
              ...ghostBtn,
              width: '100%',
              color: '#fda4af',
              borderColor: 'rgba(244,63,94,0.32)',
              background: 'rgba(244,63,94,0.08)',
              opacity: rotating || qr.status === 'loading' ? 0.55 : 1,
              cursor: rotating || qr.status === 'loading' ? 'not-allowed' : 'pointer',
            }}
          >
            {rotating ? 'Generando…' : 'Generar un QR nuevo'}
          </button>
        )}
      </div>
    </section>
  );
}
