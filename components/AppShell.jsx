'use client';
// Marco del área privada del club.
//   - Ordenador (≥ 900 px): barra lateral de 232 px con logo, nombre del club y menú.
//   - Móvil (< 900 px): barra inferior fija (Inicio · Eventos · Puerta · Fotos · Más);
//     «Más» abre una hoja con el resto, Perfil y Cerrar sesión.
// El padding y el ancho máximo del contenido los pone solo este componente.
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import NavIcon from '@/components/NavIcons';
import { getMyClub, clubDisplayName } from '@/lib/clubsApi';
import { badgeText, getPendingPhotos, pendingPhotosNow, subscribePendingPhotos } from '@/lib/pendingPhotos';
import { clearSession } from '@/lib/apiClient';
import { confirmDialog } from '@/components/Toast';

const MAIN = [
  { href: '/dashboard', label: 'Inicio', icon: 'home' },
  { href: '/events', label: 'Eventos', icon: 'events' },
  { href: '/scanner', label: 'Puerta', icon: 'door' },
  { href: '/content', label: 'Fotos', icon: 'photos', badge: 'photos' },
];
const GROWTH = [
  { href: '/promoters', label: 'Promotores', icon: 'promoters' },
  { href: '/promotions', label: 'Promociones', icon: 'promotions' },
  { href: '/referrals', label: 'Compartidos', icon: 'share' },
];
const SETTINGS = { href: '/settings', label: 'Club y ajustes', icon: 'settings' };
// Lo que en móvil va dentro de «Más».
const MORE = [...GROWTH, SETTINGS];

const isActive = (pathname, href) => pathname === href || pathname.startsWith(`${href}/`);

// Mismo cierre de sesión que Ajustes.
async function logout() {
  const ok = await confirmDialog({
    title: 'Cerrar sesión',
    message: 'Se cerrará la sesión en este dispositivo.',
    confirmText: 'Cerrar sesión',
  });
  if (!ok) return;
  clearSession();
  window.location.href = '/login';
}

// Globo con el número (fotos pendientes de revisar). Sin número o con 0, nada.
const badgeCount = (item, badges) => (item.badge ? Number(badges?.[item.badge]) || 0 : 0);
const badgeLabel = (item, n) => (n > 0 ? `${item.label}, ${n === 1 ? '1 foto pendiente' : `${n} fotos pendientes`} de revisar` : undefined);

function NavLink({ item, pathname, onNavigate, badges }) {
  const active = isActive(pathname, item.href);
  const n = badgeCount(item, badges);
  return (
    <Link
      href={item.href}
      className={`nv-nav-link${active ? ' is-active' : ''}`}
      aria-current={active ? 'page' : undefined}
      aria-label={badgeLabel(item, n)}
      onClick={onNavigate}
    >
      <NavIcon name={item.icon} />
      <span>{item.label}</span>
      {n > 0 && <span className="nv-nav-badge" aria-hidden="true">{badgeText(n)}</span>}
    </Link>
  );
}

function Sidebar({ pathname, clubName, badges }) {
  return (
    <aside className="nv-sidebar" aria-label="Menú principal">
      <Link href="/dashboard" className="nv-sidebar-brand">
        <Image src="/logo.png" alt="" width={36} height={36} className="nv-sidebar-logo" priority />
        <span style={{ minWidth: 0 }}>
          <span className="nv-sidebar-club" title={clubName || undefined}>
            {clubName || 'NightVibe'}
          </span>
          <span className="nv-sidebar-sub" style={{ display: 'block' }}>Portal de clubs</span>
        </span>
      </Link>

      <nav className="nv-nav" aria-label="Secciones">
        {MAIN.map((it) => <NavLink key={it.href} item={it} pathname={pathname} badges={badges} />)}
        <div className="nv-nav-group" id="nv-nav-growth">CRECIMIENTO</div>
        <div className="nv-nav" role="group" aria-labelledby="nv-nav-growth">
          {GROWTH.map((it) => <NavLink key={it.href} item={it} pathname={pathname} />)}
        </div>
      </nav>

      <div className="nv-sidebar-bottom nv-nav">
        <NavLink item={SETTINGS} pathname={pathname} />
      </div>
    </aside>
  );
}

function MoreSheet({ pathname, onClose }) {
  const sheetRef = useRef(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sheetRef.current?.querySelector('a,button')?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <>
      <div className="nv-sheet-overlay" onClick={onClose} aria-hidden="true" />
      <div ref={sheetRef} className="nv-sheet" role="dialog" aria-modal="true" aria-label="Más opciones">
        <div className="nv-sheet-handle" aria-hidden="true" />
        <p className="nv-sheet-title">Más</p>
        <nav className="nv-nav">
          {MORE.map((it) => <NavLink key={it.href} item={it} pathname={pathname} onNavigate={onClose} />)}
          <div className="nv-sheet-sep" />
          <button type="button" className="nv-nav-link is-danger" onClick={() => { onClose(); logout(); }}>
            <NavIcon name="logout" />
            <span>Cerrar sesión</span>
          </button>
        </nav>
      </div>
    </>
  );
}

function BottomNav({ pathname, moreOpen, onMore, badges }) {
  const moreActive = moreOpen || MORE.some((it) => isActive(pathname, it.href));
  return (
    <nav className="nv-bottom-nav" aria-label="Menú principal">
      {MAIN.map((it) => {
        const active = isActive(pathname, it.href);
        const n = badgeCount(it, badges);
        return (
          <Link key={it.href} href={it.href} className={`nv-tab-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined} aria-label={badgeLabel(it, n)}>
            <span className="nv-tab-icon">
              <NavIcon name={it.icon} size={22} />
              {n > 0 && <span className="nv-nav-badge is-dot" aria-hidden="true">{badgeText(n)}</span>}
            </span>
            <span>{it.label}</span>
          </Link>
        );
      })}
      <button
        type="button"
        className={`nv-tab-link${moreActive ? ' is-active' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={moreOpen}
        onClick={onMore}
      >
        <NavIcon name="more" size={22} />
        <span>Más</span>
      </button>
    </nav>
  );
}

export default function AppShell({ children }) {
  const pathname = usePathname() || '/';
  const [clubName, setClubName] = useState('');
  const [photosPending, setPhotosPending] = useState(() => pendingPhotosNow());
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMore = useCallback(() => setMoreOpen(false), []);

  useEffect(() => {
    let cancelled = false;
    const off = subscribePendingPhotos((n) => { if (!cancelled) setPhotosPending(n); });
    getMyClub().then((club) => {
      if (cancelled) return;
      setClubName(clubDisplayName(club));
      // Fotos pendientes: la misma petición que Inicio, una vez por carga.
      if (club?._id) getPendingPhotos(club._id);
    });
    return () => { cancelled = true; off(); };
  }, []);
  const badges = { photos: photosPending };

  // Toasts y aviso de entorno se colocan por encima de la barra inferior.
  useEffect(() => {
    document.body.setAttribute('data-nv-bottom-nav', '');
    return () => document.body.removeAttribute('data-nv-bottom-nav');
  }, []);

  // Al navegar se cierra la hoja «Más».
  useEffect(() => { setMoreOpen(false); }, [pathname]);

  return (
    <div className="nv-app">
      <Sidebar pathname={pathname} clubName={clubName} badges={badges} />
      <main className="nv-app-main" id="contenido">
        {children}
      </main>
      <BottomNav pathname={pathname} moreOpen={moreOpen} onMore={() => setMoreOpen(true)} badges={badges} />
      {moreOpen && <MoreSheet pathname={pathname} onClose={closeMore} />}
    </div>
  );
}
