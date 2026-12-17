import PurchaseResult from '@/components/PurchaseResult';

export default function PurchaseCancelPage() {
  return (
    <PurchaseResult tone="cancel" title="Pago cancelado">
      <p>No se ha cobrado nada. Si quieres, puedes volver a intentarlo desde la app NightVibe.</p>
    </PurchaseResult>
  );
}
