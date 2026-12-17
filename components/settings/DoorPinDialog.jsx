'use client';
// El PIN de una persona del equipo de puerta, en grande y UNA sola vez
// (al darla de alta o al cambiarle el PIN). No se guarda en ningún sitio.
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui';
import { toast } from '@/components/Toast';
import { copyText } from '@/lib/promoterUtils';

export default function DoorPinDialog({ data, onClose }) {
  const doneRef = useRef(null);

  useEffect(() => {
    if (!data) return undefined;
    const t = setTimeout(() => doneRef.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [data]);

  if (!data) return null;
  const { name, username, pin, isNew } = data;
  const shown = `${pin.slice(0, 3)} ${pin.slice(3)}`;

  async function onCopy() {
    if (await copyText(pin)) toast.success('PIN copiado.');
    else toast.error('No se ha podido copiar. Apúntalo a mano.');
  }

  // No se cierra al pulsar fuera ni con Escape: el PIN no se vuelve a ver.
  return (
    <div className="nv-confirm-overlay" role="dialog" aria-modal="true" aria-labelledby="door-pin-title">
      <div className="nv-confirm nv-dialog nv-pin-dialog">
        <div>
          <h2 className="nv-h3" id="door-pin-title">{isNew ? `${name} ya está en tu equipo` : `PIN nuevo de ${name}`}</h2>
          <p className="nv-small nv-muted" style={{ margin: '6px 0 0' }}>
            Entra en la puerta con el usuario <strong className="nv-mono">{username}</strong> y este PIN.
          </p>
        </div>
        <div className="nv-pin-big" aria-label={`PIN: ${pin.split('').join(' ')}`}>{shown}</div>
        <p className="nv-notice nv-notice-warn" role="note" style={{ margin: 0 }}>
          <strong>Apúntalo ahora: no se volverá a mostrar.</strong>
        </p>
        <div className="nv-confirm-actions">
          <Button variant="secondary" onClick={onCopy}>Copiar</Button>
          <Button ref={doneRef} onClick={onClose}>Ya lo he apuntado</Button>
        </div>
      </div>
    </div>
  );
}
