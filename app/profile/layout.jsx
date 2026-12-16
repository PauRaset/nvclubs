// app/profile/layout.jsx
// /profile está fuera de app/(app) pero es privada: misma protección de sesión
// y el mismo marco (AppShell) que el resto del portal.
import SessionGuard from '@/components/SessionGuard';
import AppShell from '@/components/AppShell';

export const metadata = { title: { absolute: 'Perfil · NightVibe Clubs' } };

export default function ProfileLayout({ children }) {
  return (
    <SessionGuard>
      <AppShell>{children}</AppShell>
    </SessionGuard>
  );
}
