'use client';
// «+ Añadir persona»: nombre (obligatorio), usuario y PIN (opcionales: si se
// dejan vacíos los genera el backend).
import { useEffect, useRef, useState } from 'react';
import { Button, Input } from '@/components/ui';
import { NAME_MAX, createDoorStaff, validateNewStaff } from '@/lib/doorStaffApi';

const EMPTY = { name: '', username: '', pin: '' };

export default function NewDoorStaffDialog({ open, clubId, onClose, onCreated }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const nameRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setForm(EMPTY);
    setErrors({});
    setError('');
    const t = setTimeout(() => nameRef.current?.focus(), 30);
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose?.(); };
    document.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); document.removeEventListener('keydown', onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const set = (k) => (e) => {
    const v = k === 'pin' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value;
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((x) => ({ ...x, [k]: undefined }));
    setError('');
  };

  async function submit(e) {
    e.preventDefault();
    const v = validateNewStaff(form);
    if (Object.keys(v).length) { setErrors(v); return; }
    setSaving(true);
    setError('');
    try {
      const data = await createDoorStaff(clubId, form);
      // El backend devuelve el PIN solo si lo ha generado; si lo has escrito tú, ya lo tenemos.
      onCreated?.(data.staff, data.pin || form.pin.trim());
    } catch (err) {
      if (err?.code === 'username_taken' || err?.code === 'invalid_username') setErrors({ username: err.message });
      else if (err?.code === 'invalid_pin') setErrors({ pin: err.message });
      else if (err?.code === 'invalid_name') setErrors({ name: err.message });
      else setError(err?.message || 'No se ha podido añadir.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="nv-confirm-overlay" role="dialog" aria-modal="true" aria-labelledby="new-door-title" onClick={() => !saving && onClose?.()}>
      <form className="nv-confirm nv-dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <div>
          <h2 className="nv-h3" id="new-door-title">Añadir persona</h2>
          <p className="nv-small nv-muted" style={{ margin: '6px 0 0' }}>
            Entrará en la puerta con su usuario y un PIN de 6 cifras. Si no los pones, se crean solos.
          </p>
        </div>
        <Input
          ref={nameRef}
          label="Nombre"
          value={form.name}
          onChange={set('name')}
          maxLength={NAME_MAX}
          placeholder="Ej.: Ana López"
          autoComplete="off"
          error={errors.name}
          required
        />
        <Input
          label="Usuario (opcional)"
          value={form.username}
          onChange={set('username')}
          maxLength={32}
          placeholder="Ej.: ana.lopez"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          hint="Si lo dejas vacío, se crea a partir del nombre."
          error={errors.username}
        />
        <Input
          label="PIN (opcional)"
          value={form.pin}
          onChange={set('pin')}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          placeholder="6 cifras"
          autoComplete="off"
          hint="Si lo dejas vacío, se genera uno al azar."
          error={errors.pin}
        />
        {error && <p className="nv-notice nv-notice-error" role="alert" style={{ margin: 0 }}>{error}</p>}
        <div className="nv-confirm-actions">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button type="submit" loading={saving}>{saving ? 'Añadiendo…' : 'Añadir'}</Button>
        </div>
      </form>
    </div>
  );
}
