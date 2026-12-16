'use client';
// Barra fija abajo para guardar. Se muestra solo cuando `visible` (p. ej. con
// cambios sin guardar). En móvil queda por encima de la barra de navegación.
//   <SaveBar visible={dirty} saving={guardando} onDiscard={descartar} onSave={guardar} />
//   Dentro de un <form>: <SaveBar visible={dirty} saveType="submit" … />
import Button from '@/components/ui/Button';

export default function SaveBar({
  visible,
  message = 'Tienes cambios sin guardar',
  saving = false,
  onSave,
  onDiscard,
  saveLabel = 'Guardar cambios',
  savingLabel = 'Guardando…',
  discardLabel = 'Descartar',
  saveType = 'button',
  error,
}) {
  if (!visible) return null;
  return (
    <div className="nv-savebar" role="region" aria-label="Guardar cambios">
      <div className="nv-savebar-inner">
        <p className="nv-savebar-text" aria-live="polite">
          {error ? <span className="nv-savebar-error">{error}</span> : message}
        </p>
        <div className="nv-savebar-actions">
          {onDiscard && (
            <Button variant="ghost" onClick={onDiscard} disabled={saving}>
              {discardLabel}
            </Button>
          )}
          <Button type={saveType} onClick={saveType === 'submit' ? undefined : onSave} loading={saving}>
            {saving ? savingLabel : saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
