'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ScannerCheckin from '@/components/ScannerCheckin';
import { API_BASE } from '@/lib/apiBase';
import { confirmDialog, toast } from '@/components/Toast';
import { clubSessionState, readToken } from '@/lib/session';
import { fmtRange } from '@/lib/scannerFormat';

const KEY_STORAGE = 'nv_scanner_key';
const EVENT_STORAGE = 'nv_scanner_event';
// Caché del título para poder mostrarlo aunque la lista de eventos no cargue.
const EVENT_TITLE_STORAGE = 'nv_scanner_event_title';

const lsGet = (k) => { try { return window.localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k, v) => { try { window.localStorage.setItem(k, v); } catch {} };
const lsDel = (k) => { try { window.localStorage.removeItem(k); } catch {} };

// Tres accesos a la puerta:
//   - clave del escáner (?k= o guardada en este móvil): x-scanner-key, como siempre;
//   - sesión del club («Abrir puerta» del panel) sin clave en el móvil: se usa la
//     clave del club que da /api/clubs/mine, solo en memoria (no se guarda);
//   - equipo de puerta (usuario + PIN): vive en /puerta/[slug], no aquí.
async function clubScannerKey() {
  if (clubSessionState() !== 'ok') return '';
  try {
    const r = await fetch(`${API_BASE}/api/clubs/mine`, {
      headers: { Authorization: `Bearer ${readToken()}` },
      credentials: 'include',
      cache: 'no-store',
    });
    if (!r.ok) return '';
    const data = await r.json().catch(() => null);
    const club = Array.isArray(data) ? data[0] : data;
    return typeof club?.scannerApiKey === 'string' ? club.scannerApiKey.trim() : '';
  } catch {
    return '';
  }
}

export default function ScannerPage() {
  const backend = API_BASE;
  const apiBase = API_BASE;

  // loading | setup | events | scan
  const [phase, setPhase] = useState('loading');
  const [key, setKey] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [fromClub, setFromClub] = useState(false); // clave del club por la sesión del panel (no guardada)

  // Selección de evento
  const [events, setEvents] = useState([]);
  const [eventsState, setEventsState] = useState('idle'); // idle | loading | ok | missing | unauthorized | error
  const [event, setEvent] = useState(null); // { _id, title } | null (null = sin evento fijado)
  // ?event={id} (desde «Abrir puerta» del portal): se preselecciona cuando carga la lista.
  const wantedEventRef = useRef('');

  const loadEvents = useCallback(async (scannerKey) => {
    setEventsState('loading');
    try {
      const r = await fetch(`${apiBase}/api/checkin/events`, { headers: { 'x-scanner-key': scannerKey } });
      if (r.status === 404) { setEventsState('missing'); return null; }
      if (r.status === 401 || r.status === 403) { setEventsState('unauthorized'); return null; }
      if (!r.ok) { setEventsState('error'); return null; }
      const data = await r.json().catch(() => null);
      // Formato real: { ok: true, events: [...] }. Se acepta también un array directo.
      const list = Array.isArray(data) ? data : Array.isArray(data?.events) ? data.events : null;
      if (!list || data?.ok === false) { setEventsState('error'); return null; }
      setEvents(list);
      setEventsState('ok');
      return list;
    } catch {
      setEventsState('error');
      return null;
    }
  }, [apiBase]);

  /** Fija el evento (y lo recuerda en este móvil), como al elegirlo a mano. */
  const pickEvent = useCallback((ev) => {
    const id = String(ev._id);
    lsSet(EVENT_STORAGE, id);
    lsSet(EVENT_TITLE_STORAGE, ev.title || '');
    setEvent({ _id: id, title: ev.title || '' });
    setPhase('scan');
  }, []);

  /** Si se pidió ?event= y está en la lista de la puerta, lo fija. true si lo ha fijado. */
  const applyWantedEvent = useCallback((list, wanted = wantedEventRef.current) => {
    if (!wanted || !list) return false;
    wantedEventRef.current = '';
    // Ya aplicado: se quita de la dirección para que recargar no deshaga un cambio de evento hecho a mano.
    const url = new URL(window.location.href);
    if (url.searchParams.has('event')) {
      url.searchParams.delete('event');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }
    const found = list.find((e) => String(e._id) === wanted);
    if (found) { pickEvent(found); return true; }
    toast.info('Ese evento no está disponible en la puerta ahora mismo. Elige uno de la lista.');
    return false;
  }, [pickEvent]);

  // Arranque: clave desde ?k= o localStorage, evento pedido en ?event= y evento guardado.
  useEffect(() => {
    const url = new URL(window.location.href);
    const fromUrl = (url.searchParams.get('k') || '').trim();
    const wanted = (url.searchParams.get('event') || '').trim();
    if (fromUrl) {
      // Clave nueva (posiblemente de otro club): el evento guardado ya no vale.
      if (fromUrl !== lsGet(KEY_STORAGE)) { lsDel(EVENT_STORAGE); lsDel(EVENT_TITLE_STORAGE); }
      lsSet(KEY_STORAGE, fromUrl);
      url.searchParams.delete('k');
    }
    // ?event= se quita de la dirección cuando ya se ha aplicado (applyWantedEvent).
    wantedEventRef.current = wanted;
    if (fromUrl) {
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }

    // Con la clave decidida: evento pedido (?event=), guardado o elegir.
    const boot = (stored) => {
      setKey(stored);

      const savedId = lsGet(EVENT_STORAGE);

      if (wanted && wanted !== savedId) {
        // Evento pedido distinto del guardado: se espera a la lista para comprobarlo.
        setPhase('events');
        loadEvents(stored).then((list) => {
          if (applyWantedEvent(list, wanted)) return;
          const saved = savedId && list ? list.find((e) => String(e._id) === savedId) : null;
          if (saved) pickEvent(saved);
        });
        return;
      }
      if (!savedId) { setPhase('events'); loadEvents(stored); return; }

      // Hay evento guardado: lo usamos y refrescamos el título si la lista carga.
      setEvent({ _id: savedId, title: lsGet(EVENT_TITLE_STORAGE) });
      setPhase('scan');
      loadEvents(stored).then((list) => {
        if (!list) return;
        const found = list.find((e) => String(e._id) === savedId);
        if (found) {
          setEvent({ _id: savedId, title: found.title || '' });
          lsSet(EVENT_TITLE_STORAGE, found.title || '');
        } else {
          // El evento ya no está vigente: volver a elegir.
          lsDel(EVENT_STORAGE); lsDel(EVENT_TITLE_STORAGE);
          setEvent(null);
          setPhase('events');
        }
      });
    };

    const stored = fromUrl || lsGet(KEY_STORAGE);
    if (stored) { boot(stored); return; }
    // Sin clave en el móvil: con la sesión del club abierta se usa la del club;
    // si no, se pide (el evento pedido se aplica al guardarla).
    clubScannerKey().then((k) => {
      if (k) { setFromClub(true); boot(k); } else setPhase('setup');
    });
  }, [loadEvents, applyWantedEvent, pickEvent]);

  const saveKey = (e) => {
    e.preventDefault();
    const k = keyInput.trim();
    if (!k) return;
    lsSet(KEY_STORAGE, k);
    lsDel(EVENT_STORAGE); lsDel(EVENT_TITLE_STORAGE);
    setKey(k);
    setKeyInput('');
    setEvent(null);
    setPhase('events');
    loadEvents(k).then(applyWantedEvent);
  };

  // Borra la clave de este móvil: hay que volver a pedirla al local. Se confirma
  // antes porque el enlace está junto a otros botones y un toque sin querer la perdía.
  const changeKey = async () => {
    const ok = await confirmDialog({
      title: '¿Cambiar la clave del escáner?',
      message: 'Se borrará la clave de este móvil y tendrás que volver a pegarla (pídesela al responsable del local).',
      confirmText: 'Borrar clave',
      cancelText: 'Seguir escaneando',
      danger: true,
    });
    if (!ok) return;
    lsDel(KEY_STORAGE); lsDel(EVENT_STORAGE); lsDel(EVENT_TITLE_STORAGE);
    setKey('');
    setEvent(null);
    setEvents([]);
    setEventsState('idle');
    setPhase('setup');
  };

  const skipEvent = () => {
    // No se guarda: en la próxima carga se vuelve a pedir el evento.
    lsDel(EVENT_STORAGE); lsDel(EVENT_TITLE_STORAGE);
    setEvent(null);
    setPhase('scan');
  };

  const changeEvent = () => {
    setPhase('events');
    loadEvents(key);
  };

  // ✕: con sesión de club vuelve al panel; sin ella, a elegir evento (nunca al login).
  const exitScanner = () => {
    if (clubSessionState() === 'ok') window.location.assign('/dashboard');
    else changeEvent();
  };

  if (phase === 'scan' && key) {
    return (
      <ScannerCheckin
        backendBase={backend}
        scannerKey={key}
        eventId={event?._id || ''}
        eventTitle={event ? event.title || 'Evento seleccionado' : ''}
        onChangeKey={fromClub ? undefined : changeKey}
        onChangeEvent={changeEvent}
        onExit={exitScanner}
      />
    );
  }

  return (
    <main className="nvs-setup">
      <div className="nvs-setup-inner">
        <header className="nvs-setup-head">
          <span className="nvs-brand" aria-hidden="true">NightVibe</span>
          <h1 className="nvs-setup-title">{phase === 'setup' ? 'Puerta' : '¿Qué evento vas a escanear?'}</h1>
          {phase === 'setup' && (
            <p className="nvs-setup-lead">Para validar entradas con este móvil, pega la clave que te ha dado el local.</p>
          )}
        </header>

        {phase === 'loading' && <div className="nvs-card is-muted">Cargando…</div>}

        {phase === 'setup' && (
          <form className="nvs-card" onSubmit={saveKey}>
            <label htmlFor="scanner-key" className="nvs-label">Clave de la puerta</label>
            <input
              id="scanner-key"
              className="nv-input nvs-input"
              type="text"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Pega aquí la clave"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            <p className="nvs-help">Si no la tienes, pídesela al responsable del local.</p>
            <button type="submit" className="nvs-big-btn is-brand" disabled={!keyInput.trim()}>
              Empezar
            </button>
          </form>
        )}

        {phase === 'events' && (
          <div className="nvs-list">
            {eventsState === 'loading' && (
              <>
                <div className="nvs-card is-skeleton" aria-hidden="true" />
                <div className="nvs-card is-skeleton" aria-hidden="true" />
              </>
            )}

            {eventsState === 'ok' && events.length === 0 && (
              <div className="nvs-card is-muted">Hoy no hay eventos abiertos en este local.</div>
            )}

            {eventsState === 'ok' && events.map((ev) => (
              <button key={ev._id} type="button" className="nvs-card nvs-event-card" onClick={() => pickEvent(ev)}>
                <span className="nvs-event-card-title">{ev.title || 'Evento sin título'}</span>
                {ev.startAt && <span className="nvs-event-card-date">{fmtRange(ev.startAt, ev.endAt)}</span>}
                <span className="nvs-event-card-go" aria-hidden="true">→</span>
              </button>
            ))}

            {eventsState === 'missing' && (
              <div className="nvs-card is-muted">Este local todavía no puede elegir evento. Puedes escanear igualmente.</div>
            )}

            {eventsState === 'unauthorized' && (
              <div className="nvs-card is-danger" role="alert">
                Esta clave ya no vale. Pide la clave nueva al responsable del local.
              </div>
            )}

            {eventsState === 'error' && (
              <div className="nvs-card is-danger" role="alert">
                No se han podido cargar los eventos. Revisa la conexión.
                <button type="button" className="nvs-big-btn is-ghost" onClick={() => loadEvents(key)}>Reintentar</button>
              </div>
            )}

            {(eventsState === 'missing' || eventsState === 'error') && (
              <button type="button" className="nvs-big-btn is-ghost" onClick={skipEvent}>
                Escanear sin elegir evento
              </button>
            )}

            {fromClub ? (
              <p className="nvs-help">Entras con la sesión de tu club en este dispositivo.</p>
            ) : (
              <button type="button" className="nvs-link" onClick={changeKey}>Cambiar clave</button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
