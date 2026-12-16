// app/(app)/purchase/success/layout.jsx
// Página del comprador: el AppShell no pinta el menú del club en /purchase/*.
export const metadata = { title: { absolute: 'Pago recibido · NightVibe Clubs' } };
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default function SuccessLayout({ children }) {
  return children;
}
