// Puerta del club para su equipo (usuario + PIN). Fuera del área del club:
// sin AppShell, sin SessionGuard y sin la sesión del panel.
export const metadata = {
  title: { absolute: 'Puerta · NightVibe' },
  robots: { index: false, follow: false },
};

export default function DoorLayout({ children }) {
  return children;
}
