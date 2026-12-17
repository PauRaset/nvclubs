'use client';
// «Equipo de puerta» en Club y ajustes: las personas que validan entradas con
// su usuario y su PIN en /puerta/{doorSlug}. Menú ⋯: Cambiar PIN,
// Desactivar/Activar y Eliminar (con confirmación).
import { useCallback, useEffect, useState } from 'react';
import { toast, confirmDialog } from '@/components/Toast';
import { Badge, Button, Card, EmptyState, ErrorState, Menu, Skeleton } from '@/components/ui';
import DoorPinDialog from '@/components/settings/DoorPinDialog';
import NewDoorStaffDialog from '@/components/settings/NewDoorStaffDialog';
import { deleteDoorStaff, listDoorStaff, resetDoorStaffPin, setDoorStaffActive } from '@/lib/doorStaffApi';

const dateFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function lastAccessLabel(iso, now = Date.now()) {
  if (!iso) return 'Nunca ha entrado';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Nunca ha entrado';
  const min = Math.round((now - d.getTime()) / 60000);
  if (min < 1) return 'Último acceso: ahora mismo';
  if (min < 60) return `Último acceso: hace ${min} min`;
  if (min < 24 * 60) return `Último acceso: hace ${Math.round(min / 60)} h`;
  return `Último acceso: ${dateFmt.format(d)}`;
}

export default function DoorTeamCard({ clubId }) {
  const [staff, setStaff] = useState([]);
  const [state, setState] = useState('loading'); // loading | ok | error
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [adding, setAdding] = useState(false);
  const [pin, setPin] = useState(null); // { name, username, pin, isNew }

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      setStaff(await listDoorStaff(clubId));
      setState('ok');
    } catch (err) {
      setError(err?.message || '');
      setState('error');
    }
  }, [clubId]);

  useEffect(() => { load(); }, [load]);

  const replace = (s) => setStaff((list) => list.map((x) => (x._id === s._id ? s : x)));

  function onCreated(s, newPin) {
    setAdding(false);
    setStaff((list) => [...list, s]);
    setPin({ name: s.name, username: s.username, pin: newPin, isNew: true });
  }

  async function changePin(s) {
    const ok = await confirmDialog({
      title: `¿Cambiar el PIN de ${s.name}?`,
      message: 'Se genera un PIN nuevo y el actual deja de valer. Si está escaneando ahora, tendrá que volver a entrar.',
      confirmText: 'Cambiar PIN',
      cancelText: 'Cancelar',
    });
    if (!ok) return;
    setBusyId(s._id);
    try {
      const data = await resetDoorStaffPin(clubId, s._id);
      if (data.staff) replace(data.staff);
      setPin({ name: s.name, username: s.username, pin: String(data.pin || ''), isNew: false });
    } catch (err) {
      toast.error(err?.message || 'No se ha podido cambiar el PIN.');
    } finally {
      setBusyId('');
    }
  }

  async function toggleActive(s) {
    const next = !s.active;
    const ok = await confirmDialog(next ? {
      title: `¿Activar a ${s.name}?`,
      message: 'Podrá volver a entrar en la puerta con su usuario y su PIN.',
      confirmText: 'Activar',
      cancelText: 'Cancelar',
    } : {
      title: `¿Desactivar a ${s.name}?`,
      message: 'No podrá entrar en la puerta y, si está escaneando ahora, se le cierra la sesión al momento.',
      confirmText: 'Desactivar',
      cancelText: 'Cancelar',
      danger: true,
    });
    if (!ok) return;
    setBusyId(s._id);
    try {
      replace(await setDoorStaffActive(clubId, s._id, next));
      toast.success(next ? `${s.name} puede volver a entrar.` : `${s.name} desactivado.`);
    } catch (err) {
      toast.error(err?.message || 'No se ha podido cambiar el estado.');
    } finally {
      setBusyId('');
    }
  }

  async function remove(s) {
    const ok = await confirmDialog({
      title: `¿Eliminar a ${s.name}?`,
      message: 'Se borra de tu equipo y su usuario deja de funcionar. Las entradas que ya validó no cambian.',
      confirmText: 'Eliminar',
      cancelText: 'Cancelar',
      danger: true,
    });
    if (!ok) return;
    setBusyId(s._id);
    try {
      await deleteDoorStaff(clubId, s._id);
      setStaff((list) => list.filter((x) => x._id !== s._id));
      toast.success(`${s.name} eliminado del equipo.`);
    } catch (err) {
      toast.error(err?.message || 'No se ha podido eliminar.');
    } finally {
      setBusyId('');
    }
  }

  const addButton = <Button onClick={() => setAdding(true)}>+ Añadir persona</Button>;

  return (
    <>
      <Card
        className="nv-card-head-wrap"
        title="Equipo de puerta"
        subtitle="Cada persona valida entradas con su propio usuario y PIN. Si alguien deja de trabajar contigo, desactívalo."
        actions={state === 'ok' && staff.length > 0 ? addButton : null}
        padding={state === 'ok' && staff.length > 0 ? 'none' : 'md'}
      >
        {state === 'loading' ? (
          <Skeleton lines={3} />
        ) : state === 'error' ? (
          <ErrorState title="No se ha podido cargar el equipo" message={error} onRetry={load} />
        ) : staff.length === 0 ? (
          <EmptyState
            title="Aún no hay nadie en la puerta"
            description="Añade a las personas que validan entradas: cada una tendrá su usuario y su PIN."
            action={addButton}
          />
        ) : (
          <ul className="nv-levels">
            {staff.map((s) => {
              const busy = busyId === s._id;
              return (
                <li key={s._id} className="nv-level nv-promoter-row" aria-busy={busy || undefined}>
                  <div className="nv-level-main">
                    <div className="nv-level-title">
                      <span className="nv-level-link">{s.name}</span>
                      <Badge tone={s.active ? 'success' : 'neutral'}>{s.active ? 'Activo' : 'Inactivo'}</Badge>
                      {s.locked && <span className="nv-chip-warn">Bloqueado por intentos</span>}
                    </div>
                    <div className="nv-level-meta">
                      <span className="nv-code-chip">{s.username}</span>
                      <span>{lastAccessLabel(s.lastLoginAt)}</span>
                    </div>
                  </div>
                  <div className="nv-level-menu">
                    {busy && <span className="nv-btn-spinner" aria-label="Guardando" />}
                    <Menu
                      label={`Más acciones de ${s.name}`}
                      items={[
                        { label: 'Cambiar PIN', onSelect: () => changePin(s), disabled: busy },
                        { label: s.active ? 'Desactivar' : 'Activar', onSelect: () => toggleActive(s), disabled: busy },
                        { label: 'Eliminar', danger: true, onSelect: () => remove(s), disabled: busy },
                      ]}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <NewDoorStaffDialog open={adding} clubId={clubId} onClose={() => setAdding(false)} onCreated={onCreated} />
      <DoorPinDialog data={pin} onClose={() => setPin(null)} />
    </>
  );
}
