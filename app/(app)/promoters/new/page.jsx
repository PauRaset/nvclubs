'use client';

import { useRouter } from 'next/navigation';
import RequireClub from '@/components/RequireClub';
import PromoterForm from '@/components/PromoterForm';

export default function NewPromoterPage() {
  const router = useRouter();

  return (
    <RequireClub>
      <main className="nv-shell" style={{ padding: '8px 0 24px', maxWidth: 1040 }}>
        <section className="nv-hero">
          <div className="nv-badge">Nuevo promotor</div>
          <h1 className="nv-h1" style={{ marginTop: 14 }}>Dar de alta un promotor</h1>
          <p className="nv-lead" style={{ marginTop: 12, maxWidth: 720 }}>
            Al guardarlo tendrá su código y su enlace, listos para compartir. Después podrás habilitarlo en la lista de cada evento.
          </p>
        </section>

        <PromoterForm
          mode="create"
          onSaved={(p) => router.push(`/promoters/${p?._id || p?.id || ''}`)}
        />
      </main>
    </RequireClub>
  );
}
