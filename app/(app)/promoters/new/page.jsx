'use client';
// El alta de promotores es ahora un diálogo en /promoters: los enlaces antiguos a
// /promoters/new lo abren directamente.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function NewPromoterPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/promoters?nuevo=1');
  }, [router]);
  return null;
}
