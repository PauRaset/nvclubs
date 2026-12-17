'use client';

// Puerta del club para su equipo: cada persona entra con su usuario y su PIN
// (POST /api/door/login) y valida entradas con el escáner de siempre, usando
// el token de puerta (Authorization: Bearer). Nada del panel del club:
//   - la sesión del panel (nv_token) no se lee ni se usa aquí;
//   - al caducar (14 h) o con un 401, se vuelve al login de ESTA puerta,
//     nunca al del panel.
import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useParams } from 'next/navigation';
import ScannerCheckin from '@/components/ScannerCheckin';
import PinInput from '@/components/door/PinInput';
import { Button, Input } from '@/components/ui';
import { API_BASE } from '@/lib/apiBase';
import {
  buildDoorSession, clearDoorSession, doorLoginError, normSlug, readDoorSession,
  rememberClub, rememberedClub, saveDoorSession, staffIdFromToken,
} from '@/lib/doorSession';
import { fmtRange, fmtTimeRange, splitTodayUpcoming } from '@/lib/scannerFormat';

const EVENT_KEY = 'nv_door_event';
const userKey = (slug) => `nv_door_user:${slug}`;
const ssGet = (k) => { try { return JSON.parse(window.sessionStorage.getItem(k) || 'null'); } catch { return null; } };
const ssSet = (k, v) => { try { window.sessionStorage.setItem(k, JSON.stringify(v)); } catch {} };
const ssDel = (k) => { try { window.sessionStorage.removeItem(k); } catch {} };
const lsGet = (k) => { try { return window.localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k, v) => { try { window.localStorage.setItem(k, v); } catch {} };

// Nombre y logo del club para el login (GET /api/door/club/:slug, público).
// Si falla, se queda lo que recuerde este móvil (o el logo de NightVibe).
async function fetchDoorClub(slug) {
  try {
    const r = await fetch(`${API_BASE}/api/door/club/${encodeURIComponent(slug)}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const d = await r.json().catch(() => null);
    return d && typeof d.name === 'string' && d.name ? { name: d.name, logo: d.logo || null } : null;
  } catch {
    return null;
  }
}

const EXPIRED_NOTICE = 'Tu sesión de puerta ha terminado. Vuelve a entrar con tu usuario y tu PIN.';

function ClubBrand({ club }) {
  return (
    <div className="nv-gate-brand">
      {club?.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={club.logo} alt="" className="nv-gate-logo" />
      ) : (
        <Image src="/logo.png" alt="" width={56} height={56} className="nv-gate-logo is-nv" priority />
      )}
      <div className="nv-gate-brand-text">
        <span className="nv-gate-club">{club?.name || 'Puerta'}</span>
        <span className="nv-gate-sub">{club?.name ? 'Puerta · NightVibe' : 'NightVibe'}</span>
      </div>
    </div>
  );
}

function LoginView({ slug, club, notice, onLoggedIn }) {
  const [username, setUsername] = useState(() => lsGet(userKey(slug)));
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pinRef = useRef(null);
  const userRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => (username ? pinRef.current : userRef.current)?.focus(), 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e, pinValue = pin) {
    e?.preventDefault();
    if (busy) return;
    const u = username.trim().toLowerCase();
    if (!u || pinValue.length !== 6) {
      setError(!u ? 'Escribe tu usuario.' : 'El PIN tiene 6 cifras.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/door/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doorSlug: slug, username: u, pin: pinValue }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.token) {
        setError(doorLoginError(res.ok ? 401 : res.status));
        setPin('');
        pinRef.current?.focus();
        return;
      }
      lsSet(userKey(slug), u);
      onLoggedIn(buildDoorSession(slug, data));
    } catch {
      setError(doorLoginError(0));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="nv-auth nv-gate">
      <div className="nv-auth-box">
        <ClubBrand club={club} />
        <section className="nv-auth-card" aria-label="Entrar en la puerta">
          {notice && <p className="nv-notice nv-notice-info" role="status" style={{ margin: 0 }}>{notice}</p>}
          <h1 className="nv-auth-title">Entrar en la puerta</h1>
          <form className="nv-auth-form" onSubmit={submit} noValidate>
            <Input
              ref={userRef}
              label="Usuario"
              value={username}
              onChange={(e) => { setUsername(e.target.value); setError(''); }}
              autoComplete="username"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="Ej.: ana.lopez"
              disabled={busy}
            />
            <div className="nv-field">
              <label className="nv-label" htmlFor="door-pin">PIN</label>
              <PinInput
                ref={pinRef}
                id="door-pin"
                value={pin}
                onChange={(v) => { setPin(v); setError(''); }}
                onComplete={(v) => { if (username.trim()) submit(null, v); }}
                disabled={busy}
                invalid={Boolean(error)}
                describedBy={error ? 'door-login-error' : undefined}
              />
            </div>
            {error && <p id="door-login-error" className="nv-notice nv-notice-error" role="alert" style={{ margin: 0 }}>{error}</p>}
            <Button type="submit" block loading={busy}>{busy ? 'Entrando…' : 'Entrar'}</Button>
          </form>
          <p className="nv-small nv-muted nv-auth-foot">¿No tienes usuario o has olvidado el PIN? Pídeselo al responsable del local.</p>
        </section>
      </div>
    </main>
  );
}

function EventCard({ ev, onPick, today }) {
  return (
    <button type="button" className="nv-gate-event" onClick={() => onPick(ev)}>
      <span className="nv-gate-event-main">
        <span className="nv-gate-event-title">{ev.title || 'Evento sin título'}</span>
        {ev.startAt && (
          <span className="nv-gate-event-date">{today ? fmtTimeRange(ev.startAt, ev.endAt) : fmtRange(ev.startAt, ev.endAt)}</span>
        )}
      </span>
      <span className="nv-gate-event-go" aria-hidden="true">→</span>
    </button>
  );
}

function EventsView({ session, state, events, onPick, onRetry, onLogout }) {
  const { today, upcoming } = splitTodayUpcoming(events);
  return (
    <main className="nv-gate nv-gate-events">
      <header className="nv-gate-top">
        <ClubBrand club={session.club} />
        <div className="nv-gate-who">
          <span className="nv-gate-who-name">{session.staff.name}</span>
          <span aria-hidden="true">·</span>
          <button type="button" className="nv-gate-out" onClick={onLogout}>Salir</button>
        </div>
      </header>

      <h1 className="nv-gate-h1">¿Qué evento vas a escanear?</h1>

      {state === 'loading' && (
        <div className="nv-gate-list" aria-busy="true">
          <div className="nv-gate-event is-skeleton" aria-hidden="true" />
          <div className="nv-gate-event is-skeleton" aria-hidden="true" />
        </div>
      )}

      {state === 'error' && (
        <div className="nv-notice nv-notice-error nv-gate-msg" role="alert">
          No se han podido cargar los eventos. Revisa la conexión.
          <Button variant="secondary" onClick={onRetry}>Reintentar</Button>
        </div>
      )}

      {state === 'ok' && events.length === 0 && (
        <p className="nv-notice nv-notice-info nv-gate-msg">No hay eventos hoy ni próximos en este local.</p>
      )}

      {state === 'ok' && today.length > 0 && (
        <section className="nv-gate-group" aria-labelledby="door-today">
          <h2 id="door-today" className="nv-gate-h2">Hoy</h2>
          <div className="nv-gate-list">{today.map((ev) => <EventCard key={ev._id} ev={ev} onPick={onPick} today />)}</div>
        </section>
      )}

      {state === 'ok' && upcoming.length > 0 && (
        <section className="nv-gate-group" aria-labelledby="door-next">
          <h2 id="door-next" className="nv-gate-h2">Próximos</h2>
          <div className="nv-gate-list">{upcoming.map((ev) => <EventCard key={ev._id} ev={ev} onPick={onPick} />)}</div>
        </section>
      )}
    </main>
  );
}

export default function DoorPage() {
  const params = useParams();
  const slug = normSlug(params?.slug);

  // loading | login | events | scan
  const [phase, setPhase] = useState('loading');
  const [session, setSession] = useState(null);
  const [notice, setNotice] = useState('');
  const [club, setClub] = useState(null);
  const [events, setEvents] = useState([]);
  const [eventsState, setEventsState] = useState('idle');
  const [event, setEvent] = useState(null);

  const toLogin = useCallback((msg = '') => {
    clearDoorSession();
    ssDel(EVENT_KEY);
    setSession(null);
    setEvent(null);
    setEvents([]);
    setEventsState('idle');
    setNotice(msg);
    setClub(rememberedClub(slug));
    setPhase('login');
    fetchDoorClub(slug).then((c) => {
      if (!c) return;
      setClub(c);
      rememberClub(slug, c);
    });
  }, [slug]);

  const authHeaders = session ? { Authorization: `Bearer ${session.token}` } : null;

  const loadEvents = useCallback(async (s) => {
    setEventsState('loading');
    try {
      const r = await fetch(`${API_BASE}/api/checkin/events`, { headers: { Authorization: `Bearer ${s.token}` } });
      if (r.status === 401 || r.status === 403) { toLogin(EXPIRED_NOTICE); return null; }
      const data = await r.json().catch(() => null);
      const list = Array.isArray(data?.events) ? data.events : null;
      if (!r.ok || !list) { setEventsState('error'); return null; }
      setEvents(list);
      setEventsState('ok');
      return list;
    } catch {
      setEventsState('error');
      return null;
    }
  }, [toLogin]);

  // Arranque: solo cuenta la sesión de ESTA puerta (la del panel no sirve aquí).
  useEffect(() => {
    const s = readDoorSession(slug);
    if (!s) { toLogin(''); return; }
    setSession(s);
    const saved = ssGet(EVENT_KEY);
    if (saved && saved.doorSlug === slug && saved.who === staffIdFromToken(s.token) && saved._id) {
      setEvent({ _id: saved._id, title: saved.title || '' });
      setPhase('scan');
    } else {
      setPhase('events');
    }
    loadEvents(s);
  }, [slug, toLogin, loadEvents]);

  // Caducidad: al llegar la hora, y al volver a la pestaña con la sesión ya caducada.
  useEffect(() => {
    if (!session) return undefined;
    const ms = new Date(session.expiresAt).getTime() - Date.now();
    const t = setTimeout(() => toLogin(EXPIRED_NOTICE), Math.max(0, Math.min(ms, 2 ** 31 - 1)));
    const onVis = () => {
      if (document.visibilityState === 'visible' && !readDoorSession(slug)) toLogin(EXPIRED_NOTICE);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', onVis); };
  }, [session, slug, toLogin]);

  function onLoggedIn(s) {
    saveDoorSession(s);
    setSession(s);
    setNotice('');
    setPhase('events');
    loadEvents(s);
  }

  function pickEvent(ev) {
    const picked = { _id: String(ev._id), title: ev.title || '' };
    ssSet(EVENT_KEY, { ...picked, doorSlug: slug, who: staffIdFromToken(session.token) });
    setEvent(picked);
    setPhase('scan');
  }

  function backToEvents() {
    ssDel(EVENT_KEY);
    setEvent(null);
    setPhase('events');
    loadEvents(session);
  }

  if (phase === 'loading') return <main className="nv-auth nv-gate" aria-busy="true" />;

  if (phase === 'login') {
    return <LoginView key={notice} slug={slug} club={club} notice={notice} onLoggedIn={onLoggedIn} />;
  }

  if (phase === 'scan' && session && event) {
    return (
      <ScannerCheckin
        backendBase={API_BASE}
        authHeaders={authHeaders}
        onUnauthorized={() => toLogin(EXPIRED_NOTICE)}
        countScope={`door:${staffIdFromToken(session.token) || session.staff.name}`}
        eventId={event._id}
        eventTitle={event.title || 'Evento seleccionado'}
        doorUser={{ name: session.staff.name, onLogout: () => toLogin('') }}
        onChangeEvent={backToEvents}
        onExit={backToEvents}
      />
    );
  }

  return (
    <EventsView
      session={session}
      state={eventsState}
      events={events}
      onPick={pickEvent}
      onRetry={() => loadEvents(session)}
      onLogout={() => toLogin('')}
    />
  );
}
