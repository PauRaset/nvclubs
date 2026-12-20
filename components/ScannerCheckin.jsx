// components/ScannerCheckin.jsx
'use client';
import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { API_BASE } from '@/lib/apiBase';


const parseNV1 = (txt) => {
  if (!txt) return null;

  let clean = String(txt).trim();

  // Nota: no registramos el contenido crudo del QR (contiene el token de la
  // entrada) para evitar fugas de datos sensibles en la consola del navegador.

  // --- Normalizar prefijo "NV1" (por si acaso) ---
  if (clean.startsWith('NV1')) {
    const firstSep = (() => {
      const i1 = clean.indexOf(':');
      const i2 = clean.indexOf('?');
      if (i1 === -1) return i2;
      if (i2 === -1) return i1;
      return Math.min(i1, i2);
    })();
    if (firstSep !== -1) {
      clean = clean.slice(firstSep + 1);
    } else {
      clean = clean.slice(3);
    }
    clean = clean.trim();
  }

  // --- Si viene como URL, nos quedamos con la query ---
  const qIndex = clean.indexOf('?');
  if (qIndex !== -1) {
    const maybeQuery = clean.slice(qIndex + 1);
    if (maybeQuery.includes('=')) {
      clean = maybeQuery;
    }
  }

  // Campos posibles
  let token   = null;
  let eventId = null;
  let hmac    = null;
  let serial  = null;

  // --- Intento 1: query string (t=...&e=...&s=...&serial=...) ---
  try {
    const qp = new URLSearchParams(clean);
    token   = qp.get('t')      || qp.get('token')  || token;
    eventId = qp.get('e')      || qp.get('event')  || qp.get('eventId') || eventId;
    hmac    = qp.get('s')      || qp.get('sig')    || qp.get('signature') || hmac;
    serial  = qp.get('serial') || serial;
  } catch {
    // seguimos probando
  }

  // --- Intento 2: JSON en el QR ---
  if (clean.startsWith('{') && clean.endsWith('}')) {
    try {
      const obj = JSON.parse(clean);

      // Formato nuevo: { serial, token }
      if (obj.serial) serial = obj.serial;
      if (obj.token || obj.t) token = obj.token || obj.t;

      // Formato antiguo: { t, e, s } o variantes
      eventId = eventId || obj.e || obj.eventId || obj.event || null;
      hmac    = hmac    || obj.s || obj.sig     || obj.signature || null;
    } catch {
      // ignoramos error JSON
    }
  }

  // Necesitamos al menos el token para poder verificar el QR
  if (!token) {
    console.warn('[ScannerCheckin] no se pudo extraer un token válido del QR.');
    return null;
  }

  // eventId / hmac / serial son opcionales, se mandan por si el backend los quiere usar
  return { token, eventId, hmac, serial };
};

// --- Resultado: el color es el mensaje ---
const TONES = {
  ok:    { bg: '#15803d', fg: '#ffffff', icon: 'check' }, // verde intenso
  warn:  { bg: '#f59e0b', fg: '#1a1203', icon: 'clock' }, // ámbar
  error: { bg: '#b91c1c', fg: '#ffffff', icon: 'cross' }, // rojo
  // Problema de red o del servidor: NO es un QR malo. Gris, icono propio y se reintenta.
  offline: { bg: '#475569', fg: '#ffffff', icon: 'offline' },
  // QR incompleto: gris como los problemas que no son culpa de la entrada, pero
  // se comporta como un error (no se reintenta la misma lectura).
  neutral: { bg: '#475569', fg: '#ffffff', icon: 'cross' },
  // Lista fuera de hora: no es un error, decide la puerta (naranja, dos botones).
  late:  { bg: '#C2410C', fg: '#ffffff', icon: 'clock' },
};

// Vibración por tono: toque corto, dos toques, uno largo.
const VIBRATION = { ok: 80, warn: [120, 100, 120], late: [200, 100, 200], error: 600, neutral: 600, offline: [60, 80, 60, 80, 60] };

const AUTO_RESUME_MS = 2000;
// Sin respuesta del servidor en este tiempo: pantalla «Sin conexión».
const VERIFY_TIMEOUT_MS = 8000;
// Tras una lectura válida, el mismo QR se ignora este tiempo (sigue delante de la cámara).
const SAME_CODE_IGNORE_MS = 5000;

const timeFmt = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
const dayFmt  = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const fmtCheckedIn = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return 'Ya se registró antes';
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? `Entró a las ${timeFmt.format(d)}`
    : `Entró el ${dayFmt.format(d).replace(/\.$/, '')} a las ${timeFmt.format(d)}`;
};

// Hora de Madrid (la del local), como en el editor de la lista.
const madridTimeFmt = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const fmtEntryUntil = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? `Entrada con lista hasta las ${madridTimeFmt.format(d)}` : 'Ha pasado la hora de entrada con lista';
};

// reason del backend -> pantalla. Los tres últimos son casos del propio escáner.
const REASONS = {
  ok:            { tone: 'ok',    title: 'PUEDE PASAR',      detail: (d) => d.tierName || '' },
  // firstScannedAt: el primer escaneo válido (backend nuevo); si no llega, checkedInAt.
  duplicate:     { tone: 'warn',  title: 'YA USADA',         detail: (d) => fmtCheckedIn(d.firstScannedAt || d.checkedInAt) },
  // 409 list_late: entrada de lista pasada la hora límite. No se ha marcado: la puerta decide.
  list_late:     { tone: 'late',  title: 'LISTA · FUERA DE HORA', detail: (d) => fmtEntryUntil(d.entryUntil) },
  wrong_event:   { tone: 'error', title: 'OTRO EVENTO',      detail: (d) => `Esta entrada es de: ${d.eventTitle || 'otro evento'}` },
  wrong_club:    { tone: 'error', title: 'OTRO LOCAL',       detail: () => 'No es de este club' },
  event_ended:   { tone: 'error', title: 'EVENTO TERMINADO', detail: () => 'Esta entrada ya no es válida' },
  refunded:      { tone: 'error', title: 'REEMBOLSADA',      detail: () => 'Esta entrada fue devuelta' },
  bad_signature: { tone: 'error', title: 'QR FALSO',         detail: () => 'No lo ha emitido NightVibe' },
  invalid:       { tone: 'error', title: 'NO EXISTE',        detail: () => 'Esta entrada no está en el sistema' },
  rate_limited:  { tone: 'error', title: 'DEMASIADO RÁPIDO', detail: () => 'Espera un momento' },
  unauthorized:  { tone: 'error', title: 'CLAVE NO VÁLIDA',  detail: () => 'Pide una clave nueva al local' },
  cancelled:     { tone: 'error', title: 'ANULADA',          detail: () => 'El titular canceló esta reserva' },
  bad_request:   { tone: 'neutral', title: 'QR INCOMPLETO',    detail: () => 'Pide que abra la entrada en la app y vuelve a escanear' },
  unreadable:    { tone: 'error', title: 'QR NO RECONOCIDO', detail: () => 'No es una entrada de NightVibe' },
  // Sin respuesta (red caída o más de 8 s) o error del servidor: se reintenta la MISMA entrada.
  network:       { tone: 'offline', title: 'SIN CONEXIÓN',   detail: () => 'Toca para reintentar' },
  server_error:  { tone: 'offline', title: 'ERROR DEL SERVIDOR', detail: () => 'Toca para reintentar' },
  unknown:       { tone: 'error', title: 'NO VÁLIDA',        detail: () => '' },
};

// Edad del titular si es menor de 18 (solo llega con ok:true), o null.
const minorAgeOf = (data) => {
  const v = data?.minorAge;
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// «Entrada 1 de 2» (varias entradas del mismo pedido), o '' si no llega o es la única.
const ticketOf = (data) => {
  const i = Number(data?.ticketIndex);
  const n = Number(data?.ticketCount);
  if (!Number.isInteger(i) || !Number.isInteger(n) || n < 2 || i < 1 || i > n) return '';
  return `Entrada ${i} de ${n}`;
};

// Construye el resultado a mostrar. `debug` solo se rellena con motivos desconocidos.
const buildResult = (reason, data = {}, parsed = {}, debug = '') => {
  const known = Object.prototype.hasOwnProperty.call(REASONS, reason);
  const def = known ? REASONS[reason] : REASONS.unknown;
  // Menores (en una entrada válida y en la lista fuera de hora, que la puerta
  // aún tiene que decidir). Adultos: ambos vacíos, pantalla igual que siempre.
  const late = reason === 'list_late';
  const minorAge = reason === 'ok' || late ? minorAgeOf(data) : null;
  const ageRestricted = (reason === 'ok' || late) && data.ageRestricted === true;
  const eventMinAge = Number(data.minAge) > 0 ? Number(data.minAge) : null;
  return {
    reason: known ? reason : 'unknown',
    // No llega a la edad mínima del evento: pantalla roja aunque la entrada sea válida.
    // (Fuera de hora sigue naranja: el aviso de edad sale como etiqueta.)
    tone: ageRestricted && !late ? 'error' : def.tone,
    title: ageRestricted && !late ? 'NO PUEDE ENTRAR' : def.title,
    detail: def.detail(data),
    serial: data.serial || parsed.serial || '',
    buyerName: data.buyerName || '',
    tierName: data.tierName || '',
    // Plaza de lista de promotores: solo para mostrarlo en pantalla.
    isList: data.channel === 'list',
    promoterCode: data.promoterCode || '',
    promoterName: data.promoterName || '',
    // Solo en la pantalla verde.
    ticketOf: reason === 'ok' ? ticketOf(data) : '',
    // Dejada pasar fuera de hora (repetición con allowLate): marca en la pantalla verde.
    lateAdmitted: reason === 'ok' && data.lateAdmitted === true,
    minorAge,
    ageRestricted,
    eventMinAge,
    debug: known ? '' : (debug || reason || 'sin motivo'),
  };
};

// «Lista de Marta» (nombre del promotor); si no llega, el código; si tampoco, «Lista».
const listLabel = (r) => (r.promoterName || r.promoterCode ? `Lista de ${r.promoterName || r.promoterCode}` : 'Lista');
// Fuera de hora: «Laura Martín · LAURA» (lo que llegue).
const promoterLabel = (r) => [r.promoterName, r.promoterCode].filter(Boolean).join(' · ');

// Con un menor el portero tiene que mirar el DNI: la pantalla no se cierra sola.
const needsDoorman = (res) => !!res && (res.minorAge !== null || res.ageRestricted);

const ResultIcon = ({ kind, color }) => {
  const common = { fill: 'none', stroke: color, strokeWidth: 9, strokeLinecap: 'round', strokeLinejoin: 'round' };
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className="nvs-result-icon">
      <circle cx="60" cy="60" r="52" {...common} strokeWidth={7} opacity={0.9} />
      {kind === 'check' && <path d="M36 62 L53 79 L86 44" {...common} />}
      {kind === 'clock' && <path d="M60 32 V60 L78 72" {...common} />}
      {kind === 'cross' && <path d="M40 40 L80 80 M80 40 L40 80" {...common} />}
      {kind === 'offline' && (
        <>
          <path d="M34 58 Q60 36 86 58" {...common} strokeWidth={7} />
          <path d="M44 70 Q60 58 76 70" {...common} strokeWidth={7} />
          <circle cx="60" cy="82" r="4" fill={color} stroke="none" />
          <path d="M34 34 L86 92" {...common} strokeWidth={7} />
        </>
      )}
    </svg>
  );
};

// Escaneadas por este móvil en esta sesión del navegador (por evento; con
// countScope, además por persona: en la puerta, el portero que ha entrado).
const countKey = (eventId, scope) => `nv_scanner_scanned:${scope ? `${scope}:` : ''}${eventId || 'sin-evento'}`;
const readCount = (eventId, scope) => { try { return Number(window.sessionStorage.getItem(countKey(eventId, scope))) || 0; } catch { return 0; } };
const writeCount = (eventId, scope, n) => { try { window.sessionStorage.setItem(countKey(eventId, scope), String(n)); } catch {} };

// Acceso: authHeaders (token de puerta: { Authorization: 'Bearer …' }) o, si no
// llega, la clave del escáner (x-scanner-key), igual que siempre.
// onUnauthorized: con un 401 se llama en vez de enseñar «CLAVE NO VÁLIDA»
// (la puerta vuelve a su login). doorUser { name, onLogout }: «{Nombre} · Salir» arriba.
export default function ScannerCheckin({ backendBase=API_BASE, scannerKey, authHeaders, onUnauthorized, countScope = '', eventId: fixedEventId = '', eventTitle = '', doorUser = null, onChangeKey, onChangeEvent, onExit }) {
  const endpoint = `${(backendBase||'').replace(/\/+$/,'')}/api/checkin`;
  const accessHeaders = authHeaders || { 'x-scanner-key': scannerKey || '' };
  const accessId = JSON.stringify(accessHeaders); // para reiniciar al cambiar de acceso

  const videoRef    = useRef(null);
  const readerRef   = useRef(null);  // BrowserMultiFormatReader (uno para toda la sesión)
  const streamRef   = useRef(null);  // MediaStream: se abre una vez y se reutiliza
  const controlsRef = useRef(null);  // IScannerControls de zxing (stop() corta el bucle)
  const wakeLockRef = useRef(null);
  const sessionRef  = useRef(0);     // invalida arranques de cámara que ya no tocan
  const startingRef = useRef(-1);    // sesión con un arranque en curso (evita dos a la vez)
  const activeRef   = useRef(true);  // false tras desmontar
  const lastValidRef = useRef({ text: '', at: 0 }); // antiduplicado
  const statusRef   = useRef('scanning');
  const handleTextRef = useRef(() => {});
  const lastTickRef = useRef(0);     // último intento de lectura de zxing (vigilancia del bucle)

  const [status, setStatus] = useState('scanning'); // scanning | posting | result | camera_error
  const [message, setMessage] = useState('Apunta el QR');
  const [result, setResult] = useState(null); // ver buildResult

  // Interfaz de la puerta (no cambia la lectura ni la verificación)
  const facingRef = useRef('environment');      // cámara trasera por defecto
  const manualOpenRef = useRef(false);          // con el campo de código abierto, la cámara no lee
  const [torch, setTorch] = useState({ available: false, on: false });
  const [cameraCount, setCameraCount] = useState(0);
  const [online, setOnline] = useState(true);
  const [lastRequestOk, setLastRequestOk] = useState(null); // null = aún sin peticiones
  const [scanned, setScanned] = useState(0);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualText, setManualText] = useState('');

  const setStatusSafe = (s) => { statusRef.current = s; setStatus(s); };

  const showResult = (res) => {
    setResult(res);
    setStatusSafe('result');
    setMessage(res.title);
    navigator.vibrate?.(res.tone === 'ok' && needsDoorman(res) ? VIBRATION.warn : VIBRATION[res.tone]);
  };

  // ---- Pantalla encendida (Wake Lock), si el navegador lo admite ----
  const requestWakeLock = async () => {
    try {
      if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
      if (wakeLockRef.current && !wakeLockRef.current.released) return;
      wakeLockRef.current = await navigator.wakeLock.request('screen');
    } catch {
      // Sin permiso o sin soporte: se sigue escaneando igual.
    }
  };
  const releaseWakeLock = () => {
    try { wakeLockRef.current?.release?.(); } catch {}
    wakeLockRef.current = null;
  };

  // ---- Cámara: un solo stream, un solo bucle de lectura ----
  const stopCamera = () => {
    sessionRef.current += 1; // cualquier arranque en curso se descarta
    try { controlsRef.current?.stop(); } catch {}
    controlsRef.current = null;
    const stream = streamRef.current;
    if (stream) stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const startCamera = async () => {
    if (!activeRef.current || document.visibilityState === 'hidden') return;
    if (streamRef.current && controlsRef.current) return; // ya está en marcha
    if (startingRef.current === sessionRef.current) return; // ya se está abriendo
    stopCamera();
    const session = sessionRef.current;
    startingRef.current = session;
    try {
      await openCamera(session);
    } finally {
      if (startingRef.current === session) startingRef.current = -1;
    }
  };

  const openCamera = async (session) => {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facingRef.current } });
    } catch {
      if (session === sessionRef.current) {
        setStatusSafe('camera_error'); setMessage('No se pudo iniciar la cámara');
      }
      return;
    }
    // Desmontado, página oculta o nuevo arranque mientras se pedía la cámara.
    if (session !== sessionRef.current || !activeRef.current || !videoRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    streamRef.current = stream;
    videoRef.current.srcObject = stream;
    detectCameraFeatures(stream);

    // Si el sistema corta la cámara (otra app, llamada…), se reabre al estar visible.
    stream.getVideoTracks().forEach((track) => {
      track.onended = () => {
        if (session !== sessionRef.current) return;
        stopCamera();
        if (document.visibilityState === 'visible') setTimeout(startCamera, 500);
      };
    });

    if (!(await startDecoding(session))) return;

    if (statusRef.current === 'camera_error') { setStatusSafe('scanning'); setMessage('Apunta el QR'); }
    requestWakeLock();
  };

  // Linterna (si la cámara la ofrece) y número de cámaras, para mostrar sus botones.
  const detectCameraFeatures = (stream) => {
    try {
      const track = stream.getVideoTracks()[0];
      const caps = track?.getCapabilities?.() || {};
      setTorch({ available: !!caps.torch, on: false });
    } catch { setTorch({ available: false, on: false }); }
    navigator.mediaDevices?.enumerateDevices?.()
      .then((list) => setCameraCount(list.filter((d) => d.kind === 'videoinput').length))
      .catch(() => {});
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track) return;
    const next = !torch.on;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorch((t) => ({ ...t, on: next }));
    } catch {
      setTorch((t) => ({ ...t, available: false, on: false }));
    }
  };

  // Cambia entre cámara trasera y delantera: se cierra la actual y se abre la otra
  // (sigue habiendo una sola cámara abierta).
  const switchCamera = () => {
    facingRef.current = facingRef.current === 'environment' ? 'user' : 'environment';
    stopCamera();
    startCamera();
  };

  // Bucle de lectura de zxing sobre el <video> que ya tiene el stream (no abre otra cámara).
  const startDecoding = async (session) => {
    try { controlsRef.current?.stop(); } catch {}
    controlsRef.current = null;
    if (!readerRef.current) readerRef.current = new BrowserMultiFormatReader();
    lastTickRef.current = Date.now();
    try {
      const controls = await readerRef.current.decodeFromVideoElement(videoRef.current, (res) => {
        lastTickRef.current = Date.now();
        if (!res?.getText) return; // sin QR en este fotograma
        if (manualOpenRef.current) return; // tecleando un código: la cámara espera
        handleTextRef.current(res.getText());
      });
      if (session !== sessionRef.current) { try { controls.stop(); } catch {} return false; }
      controlsRef.current = controls;
      return true;
    } catch {
      if (session === sessionRef.current) {
        stopCamera();
        setStatusSafe('camera_error'); setMessage('No se pudo iniciar la cámara');
      }
      return false;
    }
  };

  // ---- Verificación de una entrada (con timeout) ----
  // allowLate: «Dejar pasar» tras un list_late (mismo POST con allowLate: true).
  const verify = async (parsed, text, { allowLate = false } = {}) => {
    setStatusSafe('posting'); setMessage('Verificando…');

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), VERIFY_TIMEOUT_MS);
    let r, data;
    try {
      r = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...accessHeaders },
        // eventId = evento fijado por el portero (no el del QR). Sin evento fijado no se envía.
        body: JSON.stringify({ ...parsed, eventId: fixedEventId || undefined, ...(allowLate ? { allowLate: true } : {}) }),
        signal: ctrl.signal,
      });
      data = await r.json().catch(() => ({}));
    } catch {
      // Red caída o sin respuesta en 8 s: se ofrece reintentar ESTA entrada.
      if (activeRef.current) setLastRequestOk(false);
      if (activeRef.current) showResult({ ...buildResult('network', {}, parsed), retry: { parsed, text, allowLate } });
      return;
    } finally {
      clearTimeout(timer);
    }
    if (!activeRef.current) return;

    if (r.status === 401 && onUnauthorized) { onUnauthorized(); return; }

    // Indicador de conexión y contador de este móvil (solo lo que contestó el servidor).
    const answered = r.status < 500;
    setLastRequestOk(answered);
    // «Dejar pasar» repite la misma entrada: no cuenta dos veces.
    if (answered && !allowLate) {
      setScanned((n) => { const next = n + 1; writeCount(fixedEventId, countScope, next); return next; });
    }

    if (r.ok && data?.ok) {
      lastValidRef.current = { text, at: Date.now() };
      showResult(buildResult('ok', data, parsed));
      return;
    }

    let reason = String(data?.reason || '').toLowerCase();
    if (!reason && r.status === 401) reason = 'unauthorized';
    if (!reason && r.status === 429) reason = 'rate_limited';
    if (!reason && r.status >= 500) reason = 'server_error';
    const res = buildResult(reason, data, parsed, reason || `HTTP ${r.status}`);
    if (res.reason === 'list_late') { showResult({ ...res, late: { parsed, text } }); return; }
    showResult(res.tone === 'offline' ? { ...res, retry: { parsed, text, allowLate } } : res);
  };

  // Cada lectura de zxing pasa por aquí (siempre con el estado actual).
  handleTextRef.current = (text) => {
    if (statusRef.current !== 'scanning') return;
    // Antiduplicado: el QR recién validado sigue delante de la cámara.
    const last = lastValidRef.current;
    if (text === last.text && Date.now() - last.at < SAME_CODE_IGNORE_MS) return;

    const parsed = parseNV1(text);
    if (!parsed) { showResult(buildResult('unreadable')); return; } // decide el portero
    verify(parsed, text);
  };

  // Arranque y parada. Al desmontar (o cambiar de evento/clave) se libera todo.
  useEffect(() => {
    activeRef.current = true;
    setStatusSafe('scanning');
    setMessage('Apunta el QR');
    startCamera();
    return () => {
      activeRef.current = false;
      stopCamera();
      releaseWakeLock();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendBase, accessId, fixedEventId]);

  // Conexión: navigator.onLine + el resultado de la última petición.
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  useEffect(() => { setScanned(readCount(fixedEventId, countScope)); }, [fixedEventId, countScope]);

  // Código a mano: misma lectura y misma petición que con la cámara.
  const openManual = () => { manualOpenRef.current = true; setManualText(''); setManualOpen(true); };
  const closeManual = () => { manualOpenRef.current = false; setManualOpen(false); };
  const submitManual = (e) => {
    e.preventDefault();
    const text = manualText.trim();
    if (!text) return;
    closeManual();
    handleTextRef.current(text);
  };

  // Vigilancia: zxing corta su bucle ante un error inesperado sin avisar. Si deja de
  // intentar leer (~1 intento cada 0,5 s), se relanza sobre el mismo stream.
  useEffect(() => {
    const id = setInterval(() => {
      if (!streamRef.current || !controlsRef.current) return;
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastTickRef.current > 4000) startDecoding(sessionRef.current);
    }, 2000);
    return () => clearInterval(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Página oculta (bloqueo, otra app): se suelta la cámara. Al volver se reabre sola.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stopCamera();
        releaseWakeLock();
      } else {
        startCamera();
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resumeScan = () => {
    if (statusRef.current !== 'result') return;
    // Tras una entrada válida, los 5 s del antiduplicado cuentan desde que se vuelve
    // a escanear (con un menor el portero puede tardar más de 5 s en cerrar).
    if (result?.reason === 'ok' && lastValidRef.current.text) {
      lastValidRef.current = { ...lastValidRef.current, at: Date.now() };
    }
    setResult(null);
    setStatusSafe('scanning');
    setMessage('Apunta el QR');
    startCamera(); // por si se perdió mientras se mostraba el resultado
  };

  // «Sin conexión»: reintenta la misma entrada.
  const retryEntry = () => {
    if (statusRef.current !== 'result' || !result?.retry) return;
    const { parsed, text, allowLate } = result.retry;
    setResult(null);
    verify(parsed, text, { allowLate });
  };

  // Lista fuera de hora · «Dejar pasar»: el mismo POST con allowLate: true.
  const admitLate = () => {
    if (statusRef.current !== 'result' || !result?.late) return;
    const { parsed, text } = result.late;
    setResult(null);
    verify(parsed, text, { allowLate: true });
  };

  const retryCamera = () => {
    setStatusSafe('scanning'); setMessage('Apunta el QR');
    stopCamera();
    startCamera();
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Enter' || statusRef.current !== 'result') return;
      e.preventDefault();
      if (result?.retry) retryEntry(); else resumeScan();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  // Entrada válida: vuelve solo a escanear. El resto (y los menores) espera al portero.
  useEffect(() => {
    if (result?.tone !== 'ok' || needsDoorman(result)) return;
    const t = setTimeout(resumeScan, AUTO_RESUME_MS);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const renderResult = () => {
    if (status !== 'result' || !result) return null;
    const isOk = result.tone === 'ok';
    // Se cierra sola (adulto con entrada válida) o espera a «Escanear siguiente».
    const autoResume = isOk && !needsDoorman(result);
    // Sin conexión / error del servidor: tocar en cualquier sitio reintenta la misma entrada.
    const canRetry = !!result.retry;
    // Plaza de lista (válida o ya usada).
    const showList = result.isList && (isOk || result.reason === 'duplicate');
    // Lista fuera de hora: decide la puerta con «Dejar pasar» / «No pasa».
    const isLate = !!result.late;
    const tone = TONES[result.tone];
    return (
      <div
        className="nvs-result-wrap"
        onClick={canRetry ? retryEntry : autoResume ? resumeScan : undefined}
      >
        <div
          role="alertdialog"
          aria-live="assertive"
          aria-label={`${result.title}${result.detail ? `. ${result.detail}` : ''}`}
          className={`nvs-result is-${result.tone}`}
          style={{ '--nvs-fg': tone.fg }}
        >
          <div className="nvs-result-main">
            <ResultIcon kind={tone.icon} color={tone.fg} />
            <div style={{ minWidth: 0 }}>
              <div className="nvs-result-title">{result.title}</div>
              {result.detail && <div className="nvs-result-detail">{result.detail}</div>}
              {result.ticketOf && <div className="nvs-result-count">{result.ticketOf}</div>}
              {result.buyerName && <div className="nvs-result-name">{result.buyerName}</div>}
              {isLate && result.tierName && <div className="nvs-result-name">{result.tierName}</div>}
            </div>
          </div>

          {(result.ageRestricted || result.minorAge !== null || showList || result.lateAdmitted || (isLate && promoterLabel(result))) && (
            <div className="nvs-tags">
              {result.lateAdmitted && <span className="nvs-tag is-late">Admitido fuera de hora</span>}
              {isLate && promoterLabel(result) && <span className="nvs-tag">{promoterLabel(result)}</span>}
              {result.ageRestricted && (
                <span role="alert" className="nvs-tag is-danger">
                  NO CUMPLE LA EDAD MÍNIMA{result.eventMinAge ? ` (+${result.eventMinAge})` : ''}
                </span>
              )}
              {result.minorAge !== null && (
                <span className="nvs-tag is-minor">MENOR · {result.minorAge} años · pide el DNI</span>
              )}
              {showList && (
                <span className="nvs-tag">{listLabel(result)}</span>
              )}
            </div>
          )}

          {result.serial && <div className="nvs-result-serial nv-mono">{result.serial}</div>}
          {result.debug && <div className="nvs-result-serial nv-mono">{result.debug}</div>}

          {autoResume && (
            <div className="nvs-countdown" aria-hidden="true">
              <div style={{ animationDuration: `${AUTO_RESUME_MS}ms` }} />
            </div>
          )}

          {result.reason === 'unauthorized' && onChangeKey && (
            <button type="button" className="nvs-result-btn is-ghost" onClick={(e) => { e.stopPropagation(); onChangeKey(); }}>
              Cambiar clave
            </button>
          )}

          {isLate ? (
            <div className="nvs-result-actions is-late">
              <button type="button" className="nvs-result-btn is-solid" onClick={(e) => { e.stopPropagation(); admitLate(); }}>
                Dejar pasar
              </button>
              <button type="button" className="nvs-result-btn is-ghost" onClick={(e) => { e.stopPropagation(); resumeScan(); }}>
                No pasa
              </button>
            </div>
          ) : canRetry ? (
            <div className="nvs-result-actions">
              <button type="button" className="nvs-result-btn is-solid" onClick={(e) => { e.stopPropagation(); retryEntry(); }}>
                Reintentar esta entrada
              </button>
              <button type="button" className="nvs-result-btn is-ghost" onClick={(e) => { e.stopPropagation(); resumeScan(); }}>
                Escanear otra
              </button>
            </div>
          ) : !autoResume ? (
            <button type="button" className="nvs-result-btn is-solid" onClick={(e) => { e.stopPropagation(); resumeScan(); }}>
              Escanear siguiente
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  const connected = online && lastRequestOk !== false;

  return (
    <div className="nvs-screen">
      <video ref={videoRef} autoPlay muted playsInline className="nvs-video" />
      <p className="nv-visually-hidden" aria-live="polite">{message}</p>

      <header className="nvs-top">
        <button type="button" className="nvs-round is-sm" onClick={onExit} aria-label="Salir del escáner">
          <span aria-hidden="true">✕</span>
        </button>
        <button type="button" className="nvs-event" onClick={onChangeEvent} aria-label={`${eventTitle || 'Sin evento fijado'}. Cambiar evento`}>
          <span className="nvs-event-title">{eventTitle || 'Sin evento fijado'}</span>
          <span className="nvs-event-change">Cambiar evento</span>
        </button>
        <div className="nvs-status">
          <span className={`nvs-conn${connected ? ' is-on' : ''}`} role="status">
            <span className="nvs-dot" aria-hidden="true" />
            {connected ? 'Conectado' : 'Sin conexión'}
          </span>
          <span className="nvs-count">Escaneadas: {scanned}</span>
        </div>
        {doorUser && (
          <div className="nvs-who">
            <span className="nvs-who-name">{doorUser.name}</span>
            <span aria-hidden="true">·</span>
            <button type="button" className="nvs-who-out" onClick={doorUser.onLogout}>Salir</button>
          </div>
        )}
      </header>

      <div className="nvs-aim" aria-hidden={status === 'result'}>
        <div className="nvs-frame">
          <span className="nvs-corner is-tl" /><span className="nvs-corner is-tr" />
          <span className="nvs-corner is-bl" /><span className="nvs-corner is-br" />
        </div>
        <p className="nvs-hint">
          {status === 'posting' ? 'Verificando…' : status === 'camera_error' ? 'No se ha podido abrir la cámara' : 'Apunta al QR de la entrada'}
        </p>
        {status === 'camera_error' && (
          <button type="button" className="nvs-result-btn is-solid" onClick={retryCamera} style={{ maxWidth: 280 }}>
            Reintentar cámara
          </button>
        )}
      </div>

      <div className="nvs-tools">
        {torch.available && (
          <button type="button" className={`nvs-round${torch.on ? ' is-on' : ''}`} onClick={toggleTorch} aria-pressed={torch.on} aria-label={torch.on ? 'Apagar linterna' : 'Encender linterna'}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8l-1 6H9L8 2Zm1 6h6l-1 14h-4L9 8Zm3 5v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        )}
        {cameraCount > 1 && (
          <button type="button" className="nvs-round" onClick={switchCamera} aria-label="Cambiar de cámara">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4V8Zm5 6a3 3 0 0 0 5.2 2M15 13a3 3 0 0 0-5.2-2M14 16h1v-1M10 11H9v1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        )}
        <button type="button" className="nvs-round" onClick={openManual} aria-label="Introducir código">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M7 14h10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>

      {manualOpen && (
        <div className="nvs-result-wrap" onClick={closeManual}>
          <form className="nvs-manual" role="dialog" aria-modal="true" aria-labelledby="nvs-manual-title" onClick={(e) => e.stopPropagation()} onSubmit={submitManual}>
            <h2 id="nvs-manual-title" className="nvs-manual-title">Introducir código</h2>
            <label htmlFor="nvs-manual-input" className="nvs-manual-help">
              Pega o escribe el código completo de la entrada (el texto de su QR).
            </label>
            <textarea
              id="nvs-manual-input"
              className="nv-input"
              rows={3}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              autoFocus
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            <div className="nvs-result-actions">
              <button type="submit" className="nvs-result-btn is-brand" disabled={!manualText.trim()}>Validar</button>
              <button type="button" className="nvs-result-btn is-ghost" onClick={closeManual}>Cancelar</button>
            </div>
          </form>
        </div>
      )}

      {renderResult()}
    </div>
  );
}
