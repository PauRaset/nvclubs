// Página del comprador tras pagar en Stripe: fuera del área del club.
export const metadata = { title: { absolute: 'Pago completado · NightVibe' } };
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default function SuccessLayout({ children }) {
  return children;
}
