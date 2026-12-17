'use client';
// «Acceso antiguo con clave»: la clave única del escáner (/scanner?k=…), plegada
// y marcada como obsoleta. Sigue funcionando igual; con ella no se sabe quién escanea.
import { useState } from 'react';
import { Badge } from '@/components/ui';
import DoorAccessCard from '@/components/settings/DoorAccessCard';

export default function LegacyDoorKey({ clubId, clubName, initialKey }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="nv-card nv-collapse">
      <button
        type="button"
        className="nv-collapse-head"
        aria-expanded={open}
        aria-controls="legacy-door-key"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="nv-collapse-title">
          <span className="nv-card-title nv-legacy-title">
            Acceso antiguo con clave <Badge tone="warning">Obsoleto</Badge>
          </span>
          <span className="nv-card-subtitle">Una sola clave para todos los móviles. Mejor usa el equipo de puerta.</span>
        </span>
        <span className="nv-collapse-icon" aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div id="legacy-door-key" className="nv-collapse-body nv-stack">
          <p className="nv-notice nv-notice-warn" role="note" style={{ margin: 0 }}>
            Sigue funcionando, pero con la clave no se sabe quién valida cada entrada y, si se filtra, hay que cambiarla en todos los móviles.
            Para escanear tú desde el panel no hace falta: «Abrir puerta» usa tu sesión.
          </p>
          <DoorAccessCard clubId={clubId} clubName={clubName} initialKey={initialKey} embedded />
        </div>
      )}
    </section>
  );
}
