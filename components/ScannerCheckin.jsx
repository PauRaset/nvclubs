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
};

// Vibración por tono: toque corto, dos toques, uno largo.
const VIBRATION = { ok: 80, warn: [120, 100, 120], error: 600, offline: [60, 80, 60, 80, 60] };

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

// reason del backend -> pantalla. Los tres últimos son casos del propio escáner.
const REASONS = {
  ok:            { tone: 'ok',    title: 'PUEDE PASAR',      detail: (d) => d.tierName || '' },
  duplicate:     { tone: 'warn',  title: 'YA USADA',         detail: (d) => fmtCheckedIn(d.checkedInAt) },
  wrong_event:   { tone: 'error', title: 'OTRO EVENTO',      detail: (d) => `Esta entrada es de: ${d.eventTitle || 'otro evento'}` },
  wrong_club:    { tone: 'error', title: 'OTRO LOCAL',       detail: () => 'No es de este club' },
  event_ended:   { tone: 'error', title: 'EVENTO TERMINADO', detail: () => 'Esta entrada ya no es válida' },
  refunded:      { tone: 'error', title: 'REEMBOLSADA',      detail: () => 'Esta entrada fue devuelta' },
  bad_signature: { tone: 'error', title: 'QR FALSO',         detail: () => 'No lo ha emitido NightVibe' },
  invalid:       { tone: 'error', title: 'NO EXISTE',        detail: () => 'Esta entrada no está en el sistema' },
  rate_limited:  { tone: 'error', title: 'DEMASIADO RÁPIDO', detail: () => 'Espera un momento' },
  unauthorized:  { tone: 'error', title: 'CLAVE NO VÁLIDA',  detail: () => 'Pide una clave nueva al local' },
  cancelled:     { tone: 'error', title: 'ANULADA',          detail: () => 'El titular canceló esta reserva' },
  bad_request:   { tone: 'error', title: 'QR INCOMPLETO',    detail: () => 'Pide que abra la entrada en la app y vuelve a escanear' },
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

// Construye el resultado a mostrar. `debug` solo se rellena con motivos desconocidos.
const buildResult = (reason, data = {}, parsed = {}, debug = '') => {
  const known = Object.prototype.hasOwnProperty.call(REASONS, reason);
  const def = known ? REASONS[reason] : REASONS.unknown;
  // Menores (solo en una entrada válida). Adultos: ambos vacíos, pantalla igual que siempre.
  const minorAge = reason === 'ok' ? minorAgeOf(data) : null;
  const ageRestricted = reason === 'ok' && data.ageRestricted === true;
  const eventMinAge = Number(data.minAge) > 0 ? Number(data.minAge) : null;
  return {
    reason: known ? reason : 'unknown',
    // No llega a la edad mínima del evento: pantalla roja aunque la entrada sea válida.
    tone: ageRestricted ? 'error' : def.tone,
    title: ageRestricted ? 'NO PUEDE ENTRAR' : def.title,
    detail: def.detail(data),
    serial: data.serial || parsed.serial || '',
    buyerName: data.buyerName || '',
    // Plaza de lista de promotores: solo para mostrarlo en pantalla.
    isList: data.channel === 'list',
    promoterCode: data.promoterCode || '',
    minorAge,
    ageRestricted,
    eventMinAge,
    debug: known ? '' : (debug || reason || 'sin motivo'),
  };
};

// Con un menor el portero tiene que mirar el DNI: la pantalla no se cierra sola.
const needsDoorman = (res) => !!res && (res.minorAge !== null || res.ageRestricted);

const Banner = ({ type='info', children }) => {
  const c = { success:'#22c55e', warn:'#f59e0b', error:'#ef4444', info:'#0ea5e9' }[type];
  return (
    <div style={{position:'absolute',top:12,left:12,padding:'6px 10px',background:c,color:'#001015',borderRadius:8,fontWeight:800}}>
      {children}
    </div>
  );
};

const ResultIcon = ({ kind, color }) => {
  const common = { fill: 'none', stroke: color, strokeWidth: 9, strokeLinecap: 'round', strokeLinejoin: 'round' };
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" style={{ width: 'min(42vw, 30vh, 200px)', height: 'auto', display: 'block' }}>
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

export default function ScannerCheckin({ backendBase=API_BASE, scannerKey, eventId: fixedEventId = '', onChangeKey }) {
  const endpoint = `${(backendBase||'').replace(/\/+$/,'')}/api/checkin`;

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
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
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
  const verify = async (parsed, text) => {
    setStatusSafe('posting'); setMessage('Verificando…');

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), VERIFY_TIMEOUT_MS);
    let r, data;
    try {
      r = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-scanner-key': scannerKey || '' },
        // eventId = evento fijado por el portero (no el del QR). Sin evento fijado no se envía.
        body: JSON.stringify({ ...parsed, eventId: fixedEventId || undefined }),
        signal: ctrl.signal,
      });
      data = await r.json().catch(() => ({}));
    } catch {
      // Red caída o sin respuesta en 8 s: se ofrece reintentar ESTA entrada.
      if (activeRef.current) showResult({ ...buildResult('network', {}, parsed), retry: { parsed, text } });
      return;
    } finally {
      clearTimeout(timer);
    }
    if (!activeRef.current) return;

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
    showResult(res.tone === 'offline' ? { ...res, retry: { parsed, text } } : res);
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
  }, [backendBase, scannerKey, fixedEventId]);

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
    const { parsed, text } = result.retry;
    setResult(null);
    verify(parsed, text);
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
    const tone = TONES[result.tone];
    const isOk = result.tone === 'ok';
    // Se cierra sola (adulto con entrada válida) o espera a «Escanear siguiente».
    const autoResume = isOk && !needsDoorman(result);
    // Sin conexión / error del servidor: tocar en cualquier sitio reintenta la misma entrada.
    const canRetry = !!result.retry;
    // Plaza de lista (válida o ya usada): "LISTA · CÓDIGO" y el nombre, en grande.
    const showList = result.isList && (isOk || result.reason === 'duplicate');
    return (
      <div
        role="alertdialog"
        aria-live="assertive"
        aria-label={`${result.title}${result.detail ? `. ${result.detail}` : ''}`}
        onClick={canRetry ? retryEntry : autoResume ? resumeScan : undefined}
        style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: tone.bg, color: tone.fg,
          display: 'flex', flexDirection: 'column',
          padding: 'max(20px, env(safe-area-inset-top)) 20px max(20px, env(safe-area-inset-bottom))',
          overflowY: 'auto',
        }}
      >
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 18, minHeight: 0 }}>
          <ResultIcon kind={tone.icon} color={tone.fg} />
          <div style={{ fontSize: 'clamp(38px, 12vw, 76px)', fontWeight: 900, lineHeight: 1, letterSpacing: '-0.01em' }}>
            {result.title}
          </div>
          {result.detail && (
            <div style={{ fontSize: 'clamp(20px, 6vw, 30px)', fontWeight: isOk ? 900 : 700, lineHeight: 1.2, maxWidth: 560, overflowWrap: 'anywhere' }}>
              {result.detail}
            </div>
          )}
          {result.ageRestricted && (
            <div role="alert" style={{ background: '#ffffff', color: '#b91c1c', border: '4px solid #7f1d1d', borderRadius: 16, padding: '14px 18px', maxWidth: 560, fontSize: 'clamp(22px, 6.5vw, 34px)', fontWeight: 900, lineHeight: 1.15, overflowWrap: 'anywhere' }}>
              NO CUMPLE LA EDAD MÍNIMA DEL EVENTO{result.eventMinAge ? ` (+${result.eventMinAge})` : ''} — no puede entrar
            </div>
          )}
          {result.minorAge !== null && (
            <div style={{ background: '#fde047', color: '#1a1203', border: '4px solid #1a1203', borderRadius: 16, padding: '12px 18px', maxWidth: 560, fontSize: 'clamp(22px, 6.5vw, 34px)', fontWeight: 900, lineHeight: 1.15, overflowWrap: 'anywhere' }}>
              MENOR · {result.minorAge} años — pide el DNI
            </div>
          )}
          {showList && (
            <div style={{ display: 'grid', gap: 10, justifyItems: 'center', maxWidth: 560 }}>
              <div style={{ fontSize: 'clamp(24px, 8vw, 40px)', fontWeight: 900, lineHeight: 1.1, letterSpacing: '0.02em', padding: '6px 16px', borderRadius: 14, border: '3px solid currentColor', overflowWrap: 'anywhere' }}>
                LISTA{result.promoterCode ? ` · ${result.promoterCode}` : ''}
              </div>
              {result.buyerName && (
                <div style={{ fontSize: 'clamp(20px, 6vw, 30px)', fontWeight: 800, lineHeight: 1.2, overflowWrap: 'anywhere' }}>
                  {result.buyerName}
                </div>
              )}
            </div>
          )}
          {result.debug && (
            <div className="nv-mono" style={{ fontSize: 13, opacity: 0.8 }}>{result.debug}</div>
          )}
        </div>

        <div style={{ display: 'grid', gap: 12, width: '100%', maxWidth: 560, margin: '0 auto' }}>
          {(result.serial || (result.buyerName && !showList)) && (
            <div style={{ fontSize: 14, opacity: 0.85, textAlign: 'center', lineHeight: 1.4, overflowWrap: 'anywhere' }}>
              {result.buyerName && !showList && <div>{result.buyerName}</div>}
              {result.serial && <div className="nv-mono">{result.serial}</div>}
            </div>
          )}

          {autoResume && (
            <div style={{ height: 4, borderRadius: 999, background: 'rgba(255,255,255,.25)', overflow: 'hidden' }}>
              <div style={{ height: '100%', background: tone.fg, transformOrigin: 'left', animation: `nvsCountdown ${AUTO_RESUME_MS}ms linear forwards` }} />
            </div>
          )}

          {result.reason === 'unauthorized' && onChangeKey && (
            <button type="button" className="nv-btn nv-btn-block" onClick={onChangeKey}
                    style={{ background: 'transparent', color: tone.fg, borderColor: 'currentColor' }}>
              Cambiar clave
            </button>
          )}

          {canRetry ? (
            <>
              <button type="button" className="nv-btn nv-btn-block" onClick={(e) => { e.stopPropagation(); retryEntry(); }}
                      style={{ minHeight: 64, fontSize: 20, background: '#ffffff', color: '#1e293b', border: 0 }}>
                Reintentar esta entrada (↵)
              </button>
              <button type="button" className="nv-btn nv-btn-block" onClick={(e) => { e.stopPropagation(); resumeScan(); }}
                      style={{ minHeight: 56, fontSize: 18, background: 'rgba(0,0,0,.35)', color: '#ffffff', border: 0 }}>
                Escanear otra
              </button>
            </>
          ) : (
            <button type="button" className="nv-btn nv-btn-block" onClick={resumeScan}
                    style={{ minHeight: 64, fontSize: 20, background: 'rgba(0,0,0,.35)', color: '#ffffff', border: 0 }}>
              Escanear siguiente (↵)
            </button>
          )}
        </div>
        <style>{'@keyframes nvsCountdown{from{transform:scaleX(1)}to{transform:scaleX(0)}}'}</style>
      </div>
    );
  };

  return (
    <div style={{background:'#0b0f19',border:'1px solid #1e293b',borderRadius:12,overflow:'hidden'}}>
      <div style={{position:'relative',aspectRatio:'4 / 3',background:'#000'}}>
        {status==='scanning' && <Banner type="info">Escaneando…</Banner>}
        {status==='posting'  && <Banner type="info">Verificando…</Banner>}
        {status==='camera_error' && <Banner type="error">Sin cámara: revisa los permisos</Banner>}
        <video ref={videoRef} autoPlay muted playsInline style={{width:'100%',height:'100%',objectFit:'cover'}} />
      </div>
      {renderResult()}

      <div style={{padding:12,color:'#9ca3af',fontSize:14}}>
        <div><b>Estado:</b> {message}</div>
        {status === 'camera_error' && (
          <button type="button" className="nv-btn nv-btn-block" onClick={retryCamera} style={{ marginTop: 10 }}>
            Reintentar cámara
          </button>
        )}
      </div>
    </div>
  );
}
