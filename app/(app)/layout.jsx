// app/(app)/layout.jsx
'use client';

import AppShell from '@/components/AppShell';
import SessionGuard from '@/components/SessionGuard';


// Layout único para TODA el área privada (dashboard, eventos, crear, escáner, perfil).
// SessionGuard: sin sesión de club válida (o caducada) lleva al login.
// NO exportes nada más aquí.
export default function AppLayout({ children }) {
  return (
    <SessionGuard>
      <AppShell>{children}</AppShell>
    </SessionGuard>
  );
}
