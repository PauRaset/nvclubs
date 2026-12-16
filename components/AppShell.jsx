'use client';
// Marco del área privada del club.
//   - Ordenador (≥ 900 px): barra lateral de 232 px con logo, nombre del club y menú.
//   - Móvil (< 900 px): barra inferior fija (Inicio · Eventos · Puerta · Fotos · Más);
//     «Más» abre una hoja con el resto, Perfil y Cerrar sesión.
// El padding y el ancho máximo del contenido los pone solo este componente.
// /purchase/* (comprador de entradas) se pinta sin el menú del club.
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import NavIcon from '@/components/NavIcons';
import { getMyClub, clubDisplayName } from '@/lib/clubsApi';
import { clearSession } from '@/lib/apiClient';
import { confirmDialog } from '@/components/Toast';

const MAIN = [
  { href: '/dashboard', label: 'Inicio', icon: 'home' },
  { href: '/events', label: 'Eventos', icon: 'events' },
  { href: '/scanner', label: 'Puerta', icon: 'door' },
  { href: '/content', label: 'Fotos', icon: 'photos' },
];
const GROWTH = [
  { href: '/promoters', label: 'Promotores', icon: 'promoters' },
  { href: '/promotions', label: 'Promociones', icon: 'promotions' },
  { href: '/referrals', label: 'Compartidos', icon: 'share' },
];
const SETTINGS = { href: '/settings', label: 'Club y ajustes', icon: 'settings' };
const PROFILE = { href: '/profile', label: 'Perfil', icon: 'profile' };
// Lo que en móvil va dentro de «Más».
const MORE = [...GROWTH, SETTINGS, PROFILE];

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

function NavLink({ item, pathname, onNavigate }) {
  const active = isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      className={`nv-nav-link${active ? ' is-active' : ''}`}
      aria-current={active ? 'page' : undefined}
      onClick={onNavigate}
    >
      <NavIcon name={item.icon} />
      <span>{item.label}</span>
    </Link>
  );
}

function Sidebar({ pathname, clubName }) {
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
        {MAIN.map((it) => <NavLink key={it.href} item={it} pathname={pathname} />)}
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

function BottomNav({ pathname, moreOpen, onMore }) {
  const moreActive = moreOpen || MORE.some((it) => isActive(pathname, it.href));
  return (
    <nav className="nv-bottom-nav" aria-label="Menú principal">
      {MAIN.map((it) => {
        const active = isActive(pathname, it.href);
        return (
          <Link key={it.href} href={it.href} className={`nv-tab-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
            <NavIcon name={it.icon} size={22} />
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
  const bare = pathname.startsWith('/purchase'); // comprador: sin menú del club
  const [clubName, setClubName] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMore = useCallback(() => setMoreOpen(false), []);

  useEffect(() => {
    if (bare) return undefined;
    let cancelled = false;
    getMyClub().then((club) => { if (!cancelled) setClubName(clubDisplayName(club)); });
    return () => { cancelled = true; };
  }, [bare]);

  // Toasts y aviso de entorno se colocan por encima de la barra inferior.
  useEffect(() => {
    if (bare) return undefined;
    document.body.setAttribute('data-nv-bottom-nav', '');
    return () => document.body.removeAttribute('data-nv-bottom-nav');
  }, [bare]);

  // Al navegar se cierra la hoja «Más».
  useEffect(() => { setMoreOpen(false); }, [pathname]);

  if (bare) return children;

  return (
    <div className="nv-app">
      <Sidebar pathname={pathname} clubName={clubName} />
      <main className="nv-app-main" id="contenido">
        {children}
      </main>
      <BottomNav pathname={pathname} moreOpen={moreOpen} onMore={() => setMoreOpen(true)} />
      {moreOpen && <MoreSheet pathname={pathname} onClose={closeMore} />}
    </div>
  );
}
