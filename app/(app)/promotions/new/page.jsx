'use client';
// Crear un nivel de promociones: el mismo editor que la edición (components/promotions/LevelEditor).
import RequireClub from '@/components/RequireClub';
import LevelEditor from '@/components/promotions/LevelEditor';

export default function NewPromotionPage() {
  return (
    <RequireClub>
      <LevelEditor mode="create" />
    </RequireClub>
  );
}
