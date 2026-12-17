// Página de acceso (login, recuperar contraseña) y páginas que ve el comprador:
// fondo --nv-bg, logo de NightVibe y una tarjeta centrada, sin el menú del club.
import Image from 'next/image';

export default function AuthCard({ children, wide = false, label }) {
  return (
    <main className="nv-auth">
      <div className={`nv-auth-box${wide ? ' is-wide' : ''}`}>
        <div className="nv-auth-logo">
          <Image src="/logo.png" alt="" width={44} height={44} priority />
          <span>NightVibe</span>
        </div>
        <section className="nv-auth-card" aria-label={label}>{children}</section>
      </div>
    </main>
  );
}
