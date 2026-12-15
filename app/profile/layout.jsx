// app/profile/layout.jsx
// /profile está fuera de app/(app) pero es privada: misma protección de sesión.
import SessionGuard from '@/components/SessionGuard';

export default function ProfileLayout({ children }) {
  return <SessionGuard>{children}</SessionGuard>;
}
