'use client';
// Club y ajustes: Perfil del club · Cobros · Equipo de puerta · Sesión.
// La sección abierta va en ?seccion= (perfil | cobros | puerta | sesion) para
// poder enlazarla; /profile redirige aquí.
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import RequireClub from '@/components/RequireClub';
import StripeConnectCard from '@/components/StripeConnectCard';
import ClubProfileForm from '@/components/settings/ClubProfileForm';
import DoorTeamCard from '@/components/settings/DoorTeamCard';
import DoorLinkCard from '@/components/settings/DoorLinkCard';
import LegacyDoorKey from '@/components/settings/LegacyDoorKey';
import { getToken, getUser, clearSession } from '@/lib/apiClient';
import { confirmDialog } from '@/components/Toast';
import { API_BASE } from '@/lib/apiBase';
import { Button, Card, ErrorState, PageHeader, Skeleton, Tabs } from '@/components/ui';

export const dynamic = 'force-dynamic';

const SECTIONS = [
  { value: 'perfil', label: 'Perfil' },
  { value: 'cobros', label: 'Cobros' },
  { value: 'puerta', label: 'Equipo de puerta' },
  { value: 'sesion', label: 'Sesión' },
];
const isSection = (v) => SECTIONS.some((s) => s.value === v);

function SettingsInner() {
  const params = useSearchParams();
  const [section, setSection] = useState(() => (isSection(params.get('seccion')) ? params.get('seccion') : 'perfil'));
  const [club, setClub] = useState({ status: 'loading', data: null });
  const [tick, setTick] = useState(0);
  const user = useMemo(() => getUser(), []);
  const [email, setEmail] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setClub({ status: 'loading', data: null });
      try {
        const token = getToken();
        const res = await fetch(`${API_BASE}/api/clubs/mine`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          credentials: 'include',
          cache: 'no-store',
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!cancelled) setClub({ status: 'ok', data: (Array.isArray(data) ? data[0] : data) || null });
      } catch (e) {
        console.error('[settings] /clubs/mine error:', e);
        if (!cancelled) setClub({ status: 'error', data: null });
      }
    })();
    return () => { cancelled = true; };
  }, [tick]);

  function changeSection(v) {
    setSection(v);
    const url = new URL(window.location.href);
    url.searchParams.set('seccion', v);
    window.history.replaceState(window.history.state, '', url);
  }

  async function logout() {
    const ok = await confirmDialog({
      title: '¿Cerrar sesión?',
      message: 'Se cerrará la sesión en este dispositivo.',
      confirmText: 'Cerrar sesión',
      cancelText: 'Cancelar',
    });
    if (!ok) return;
    clearSession();
    window.location.href = '/login';
  }

  const data = club.data;
  const clubId = data?._id || data?.id || '';
  const clubName = data?.entityName || data?.clubName || data?.name || data?.username || '';
  const shownEmail = email || data?.email || user?.email || '';

  const needsClub = (render) => {
    if (club.status === 'loading') return <Card><Skeleton lines={4} /></Card>;
    if (club.status === 'error') return <Card><ErrorState message="No se pudo cargar la configuración de tu club." onRetry={() => setTick((t) => t + 1)} /></Card>;
    if (!clubId) return <Card><p className="nv-muted" style={{ margin: 0 }}>No se ha encontrado un club asociado a tu cuenta.</p></Card>;
    return render();
  };

  return (
    <>
      <PageHeader title="Club y ajustes" />
      <div className="nv-settings-tabs">
        <Tabs label="Secciones de ajustes" value={section} onChange={changeSection} items={SECTIONS} />
      </div>

      <div className="nv-settings-body">
        {/* El perfil se monta siempre: así el email de «Sesión» sale de getMe aunque no se abra. */}
        <div hidden={section !== 'perfil'}>
          <ClubProfileForm onLoaded={(u) => setEmail(u.email || '')} />
        </div>

        {section === 'cobros' && needsClub(() => <StripeConnectCard clubId={clubId} />)}

        {section === 'puerta' && needsClub(() => (
          <div className="nv-stack">
            <DoorTeamCard clubId={clubId} />
            <DoorLinkCard clubId={clubId} clubName={clubName} />
            <LegacyDoorKey clubId={clubId} clubName={clubName} initialKey={data?.scannerApiKey || ''} />
          </div>
        ))}

        {section === 'sesion' && (
          <Card title="Sesión">
            <div className="nv-session">
              <div className="nv-field">
                <label className="nv-label" htmlFor="session-email">Email de la cuenta</label>
                <input id="session-email" className="nv-input" value={shownEmail || '—'} readOnly aria-readonly="true" />
              </div>
              <div>
                <Button variant="secondary" onClick={logout}>Cerrar sesión</Button>
              </div>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}

export default function Page() {
  return (
    <RequireClub>
      <Suspense fallback={<Card><Skeleton lines={4} /></Card>}>
        <SettingsInner />
      </Suspense>
    </RequireClub>
  );
}
