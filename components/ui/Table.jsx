'use client';

// Tabla con las clases nv-table de globals.css. En móvil hace scroll horizontal
// dentro de su caja (.nv-table-wrap), sin ensanchar la página.
//
//   <Table
//     columns={[
//       { key: 'name', label: 'Promotor' },
//       { key: 'signedUp', label: 'Apuntados', align: 'num' },
//       { key: 'payoutEUR', label: 'A pagar', align: 'num', render: (row) => formatEUR(row.payoutEUR) },
//     ]}
//     rows={rows}
//     rowKey={(row) => row.promoterId}
//     footer={{ name: 'Total', signedUp: 12 }}   // opcional: celdas por key
//     empty="Sin datos"
//   />
//
// align: 'num' (derecha, cifras tabulares) | 'center' | 'wrap' (permite saltos de línea).

const alignClass = (align) => (align === 'num' ? 'is-num' : align === 'center' ? 'is-center' : align === 'wrap' ? 'is-wrap' : undefined);

export default function Table({ columns = [], rows = [], rowKey, footer = null, empty = 'No hay datos.', caption, style }) {
  const keyOf = (row, i) => (rowKey ? rowKey(row, i) : row?._id || row?.id || i);

  return (
    <div className="nv-table-wrap" style={style}>
      <table className="nv-table">
        {caption && <caption style={{ position: 'absolute', left: -9999 }}>{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={alignClass(c.align)} style={c.width ? { width: c.width } : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length || 1} className="nv-table-empty">{empty}</td>
            </tr>
          ) : (
            rows.map((row, i) => (
              <tr key={keyOf(row, i)}>
                {columns.map((c) => (
                  <td key={c.key} className={alignClass(c.align)}>
                    {c.render ? c.render(row, i) : row?.[c.key] ?? ''}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
        {footer && rows.length > 0 && (
          <tfoot>
            <tr>
              {columns.map((c) => (
                <td key={c.key} className={alignClass(c.align)}>
                  {footer[c.key] ?? ''}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
