// Etiqueta de estado. tone: success | warning | neutral | info | danger
//   <Badge tone="success">Publicado</Badge>
//   <Badge tone="warning">Alta incompleta</Badge>
const TONES = { success: 'nv-badge-success', warning: 'nv-badge-warning', neutral: 'nv-badge-neutral', info: 'nv-badge-info', danger: 'nv-badge-danger' };

export default function Badge({ tone = 'neutral', className = '', children, ...rest }) {
  return (
    <span className={`nv-badge ${TONES[tone] || TONES.neutral} ${className}`.trim()} {...rest}>
      {children}
    </span>
  );
}
