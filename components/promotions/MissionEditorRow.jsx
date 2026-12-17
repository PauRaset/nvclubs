'use client';
// Una misión del editor de niveles: fila con número, título, tipo y objetivo,
// botones para subir/bajar y «Editar», que la despliega en su sitio.
// Fuera del editor para que los campos no pierdan el foco al escribir.
import { Badge, Button, Input, Select, Textarea } from '@/components/ui';
import { PHOTO_CRITERIA_MIN, PHOTO_CRITERIA_MAX, PHOTO_CRITERIA_EXCLUDE_MAX, isPhotoMission } from '@/lib/photoCriteria';
import {
  SELECTABLE_MISSION_TYPE_GROUPS,
  DEFAULT_UNIT_BY_TYPE,
  missionTypeName,
  isKnownMissionType,
  isSelectableMissionType,
  missionValidationText,
  missionValidationWarning,
  unitOptions,
  formatTarget,
  sanitizeTargetInput,
} from '@/lib/promotionsCatalog';

export default function MissionEditorRow({ mission, index, total, expanded, error, onToggle, onChange, onMove, onRemove }) {
  const title = (mission.title || '').trim();
  const photo = isPhotoMission(mission);
  const criteria = mission.photoCriteria || '';
  const exclude = mission.photoCriteriaExclude || '';
  const criteriaLen = criteria.trim().length;
  const criteriaBad = criteriaLen < PHOTO_CRITERIA_MIN || criteriaLen > PHOTO_CRITERIA_MAX;
  const validationText = missionValidationText(mission.type);
  const validationWarning = missionValidationWarning(mission.type);
  const bodyId = `mission-body-${mission.id}`;
  const n = index + 1;

  return (
    <li className={`nv-mission${expanded ? ' is-open' : ''}${error ? ' is-error' : ''}`}>
      <div className="nv-mission-head">
        <button type="button" className="nv-mission-toggle" onClick={onToggle} aria-expanded={expanded} aria-controls={bodyId}>
          <span className="nv-level-num" aria-hidden="true">{n}</span>
          <span className="nv-mission-summary">
            <span className={`nv-mission-title${title ? '' : ' is-empty'}`}>{title || 'Misión sin título'}</span>
            <span className="nv-mission-meta">
              <Badge tone="neutral">{missionTypeName(mission.type)}</Badge>
              <span>Objetivo: {formatTarget(mission.target, mission.unit)}</span>
            </span>
          </span>
        </button>
        <div className="nv-mission-actions">
          <button type="button" className="nv-icon-btn" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Subir misión ${n}`} title="Subir">
            <span aria-hidden="true">↑</span>
          </button>
          <button type="button" className="nv-icon-btn" onClick={() => onMove(1)} disabled={index === total - 1} aria-label={`Bajar misión ${n}`} title="Bajar">
            <span aria-hidden="true">↓</span>
          </button>
          <Button variant={expanded ? 'secondary' : 'ghost'} size="sm" onClick={onToggle} aria-expanded={expanded} aria-controls={bodyId} aria-label={`${expanded ? 'Cerrar' : 'Editar'} misión ${n}`}>
            {expanded ? 'Cerrar' : 'Editar'}
          </Button>
        </div>
      </div>

      {error && !expanded && <p role="alert" className="nv-field-error nv-mission-error">{error}</p>}

      {expanded && (
        <div id={bodyId} className="nv-mission-body">
          {error && <p role="alert" className="nv-notice nv-notice-error" style={{ margin: 0 }}>{error}</p>}

          <div className="nv-form-row nv-form-row-2">
            <Select
              label="Tipo de misión"
              value={mission.type}
              onChange={(e) => {
                const type = e.target.value;
                const prevDefaultUnit = DEFAULT_UNIT_BY_TYPE[mission.type];
                const keepUnit = mission.unit && mission.unit !== prevDefaultUnit;
                // isPhotoMission venía del GET para el tipo anterior: ya no vale.
                onChange({ type, isPhotoMission: undefined, unit: keepUnit ? mission.unit : DEFAULT_UNIT_BY_TYPE[type] || mission.unit });
              }}
            >
              {!isKnownMissionType(mission.type) && <option value={mission.type}>Tipo desconocido ({mission.type})</option>}
              {/* Misión antigua de un tipo que ya no se ofrece: se muestra, pero no se puede volver a elegir */}
              {isKnownMissionType(mission.type) && !isSelectableMissionType(mission.type) && (
                <option value={mission.type}>{missionTypeName(mission.type)} (ya no disponible)</option>
              )}
              {SELECTABLE_MISSION_TYPE_GROUPS.map(({ group, types }) => (
                <optgroup key={group} label={group}>
                  {types.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
                </optgroup>
              ))}
            </Select>
            <Input
              label="Título de la misión"
              value={mission.title || ''}
              onChange={(e) => onChange({ title: e.target.value })}
              placeholder="Ej.: Sube una foto con tu grupo"
              autoFocus={Boolean(mission.isNew)}
              error={error && !title ? 'Escribe el título de la misión.' : undefined}
            />
          </div>

          <div className="nv-form-row nv-form-row-2">
            <Input
              label="Objetivo"
              type="text"
              inputMode="numeric"
              value={mission.target ?? ''}
              onChange={(e) => onChange({ target: sanitizeTargetInput(e.target.value) })}
              placeholder="1"
            />
            <Select label="Unidad" value={mission.unit || ''} onChange={(e) => onChange({ unit: e.target.value })}>
              {!mission.unit && <option value="">Sin unidad</option>}
              {unitOptions(mission.unit).map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </Select>
          </div>

          {(validationText || validationWarning) && (
            <div className={`nv-notice ${validationWarning ? 'nv-notice-warn' : 'nv-notice-info'}`} role="note">
              <strong>Cómo se cumple.</strong> {validationText}
              {validationWarning && <div style={{ marginTop: 4, fontWeight: 700 }}>{validationWarning}</div>}
            </div>
          )}

          <Textarea
            label="Explicación para el cliente"
            value={mission.details || ''}
            onChange={(e) => onChange({ details: e.target.value, description: e.target.value })}
            placeholder="Ej.: Haz una foto con al menos tres amigos dentro del local y súbela desde la app."
            rows={3}
          />

          {photo && (
            <div className={`nv-mission-photo${error && criteriaBad ? ' is-error' : ''}`}>
              <Textarea
                label="Qué debe verse en la foto"
                required
                value={criteria}
                maxLength={PHOTO_CRITERIA_MAX}
                onChange={(e) => onChange({ photoCriteria: e.target.value })}
                rows={3}
                error={error && criteriaBad ? `Mínimo ${PHOTO_CRITERIA_MIN} caracteres (${criteriaLen}/${PHOTO_CRITERIA_MAX}).` : undefined}
                hint={`Que se pueda comprobar mirando la imagen. Sirve: «al menos tres personas juntas dentro del local». No sirve: «una foto guapa de la noche». ${criteriaLen}/${PHOTO_CRITERIA_MAX}${criteriaLen < PHOTO_CRITERIA_MIN ? ` · mín. ${PHOTO_CRITERIA_MIN}` : ''}`}
              />
              <Textarea
                label="Qué no vale (opcional)"
                value={exclude}
                maxLength={PHOTO_CRITERIA_EXCLUDE_MAX}
                onChange={(e) => onChange({ photoCriteriaExclude: e.target.value })}
                placeholder="Ej.: Capturas de pantalla o fotos sacadas de internet."
                rows={2}
                hint={`${exclude.trim().length}/${PHOTO_CRITERIA_EXCLUDE_MAX}`}
              />
            </div>
          )}

          <div className="nv-mission-foot">
            <Button variant="danger" size="sm" onClick={onRemove}>Eliminar misión</Button>
            <Button variant="secondary" size="sm" onClick={onToggle}>Listo</Button>
          </div>
        </div>
      )}
    </li>
  );
}
