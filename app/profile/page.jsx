// El perfil del club está ahora en Club y ajustes (sección «Perfil del club»).
import { redirect } from 'next/navigation';

export default function ProfileRedirect() {
  redirect('/settings?seccion=perfil');
}
