export const dynamic = 'force-dynamic'; // evita prerender estático
export const revalidate = 0;

import { Suspense } from 'react';
import PurchaseResult from '@/components/PurchaseResult';
import SuccessClient from './success-client';

export default function Page() {
  return (
    <Suspense fallback={<PurchaseResult tone="wait" title="Confirmando tu pago…" showOpenApp={false} />}>
      <SuccessClient />
    </Suspense>
  );
}
