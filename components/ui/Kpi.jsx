// Cifra clave: etiqueta, valor (cifras tabulares) y detalle opcional.
//   <Kpi label="Entradas vendidas" value="128" detail="de 200 disponibles" />
//   <Kpi label="Ingresos" value={formatEUR(1234)} loading={cargando} />
export default function Kpi({ label, value, detail, loading = false, className = '' }) {
  return (
    <div className={`nv-kpi ${className}`.trim()}>
      <div className="nv-kpi-label">{label}</div>
      {loading ? (
        <div className="nv-skeleton" style={{ height: 26, width: '60%' }} aria-label="Cargando" />
      ) : (
        <div className="nv-kpi-value">{value}</div>
      )}
      {detail && <div className="nv-kpi-help">{detail}</div>}
    </div>
  );
}
