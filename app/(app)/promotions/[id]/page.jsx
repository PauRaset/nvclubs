'use client';
// Editar un nivel de promociones (components/promotions/LevelEditor).
import { useParams } from 'next/navigation';
import RequireClub from '@/components/RequireClub';
import LevelEditor from '@/components/promotions/LevelEditor';

export default function PromotionDetailPage() {
  const params = useParams();
  const id = Array.isArray(params?.id) ? params.id[0] : params?.id;
  return (
    <RequireClub>
      <LevelEditor key={id} mode="edit" levelNumber={id} />
    </RequireClub>
  );
}
