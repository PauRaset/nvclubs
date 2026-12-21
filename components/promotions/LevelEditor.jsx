'use client';
// Editor de un nivel de promociones: el mismo para crear (/promotions/new) y
// editar (/promotions/[id]). Cada modo guarda como antes (lib/promotionLevels.js):
//  - crear: GET de los niveles y PUT …/levels con [...actuales, nuevo]; después
//    se abre el nivel creado en este mismo editor;
//  - editar: PUT …/levels/:n solo con este nivel (conserva _id y missionKey de
//    cada misión). Con 409 (otra persona lo ha guardado) se ofrece recargarlo.
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import MinorRewardFields from '@/components/MinorRewardFields';
import MissionEditorRow from '@/components/promotions/MissionEditorRow';
import Switch from '@/components/Switch';
import { toast, confirmDialog } from '@/components/Toast';
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, SaveBar, Select, Skeleton, Textarea } from '@/components/ui';
import { assertLevelsSaved, parsePhotoCriteriaError } from '@/lib/photoCriteria';
import {
  DEFAULT_UNIT_BY_TYPE,
  FALLBACK_REWARD_TYPES,
  REWARD_VALUE_MIN,
  REWARD_VALUE_MAX,
  REWARD_TITLE_MAX,
  autoRewardTitle,
  describePromotionsError,
  levelStatusLabel,
  sanitizeTargetInput,
  validateMission,
  validateRewardForm,
} from '@/lib/promotionsCatalog';
import {
  apiJson,
  buildMissionFromTemplate,
  buildNewLevel,
  extractClubId,
  levelFormFromLevel,
  levelsUrl,
  levelUrl,
  normalizeLevelForEditor,
  serializeLevelForSave,
} from '@/lib/promotionLevels';
import useUnsavedChangesGuard from '@/lib/useUnsavedChangesGuard';
import {
  MINOR_REWARD_REQUIRED_TEXT,
  isMinorRewardError,
  minorRewardStatus,
  minorRewardTemplate,
  missingRequiredMinorReward,
  validateMinorRewardForm,
} from '@/lib/minorRewards';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Formulario de un nivel nuevo. Estado preseleccionado: Activo.
function newLevelForm() {
  return {
    title: 'Nuevo nivel',
    rewardForm: { type: 'shot', value: '1', title: '' },
    description: '',
    status: 'active',
    minorForm: { title: '', description: '', minorsAllowed: false },
    missions: [buildMissionFromTemplate('Asistencia', 1), buildMissionFromTemplate('Contenido', 2)],
  };
}

const snapshotOf = (form) =>
  JSON.stringify({ ...form, missions: (form.missions || []).map(({ isNew, ...rest }) => rest) });

export default function LevelEditor({ mode = 'edit', levelNumber }) {
  const router = useRouter();
  const isCreate = mode === 'create';

  const [clubId, setClubId] = useState('');
  const [levels, setLevels] = useState([]);
  const [rewardTypes, setRewardTypes] = useState(FALLBACK_REWARD_TYPES);
  const [loadState, setLoadState] = useState(isCreate ? 'ok' : 'loading'); // loading | ok | error
  const [loadError, setLoadError] = useState('');

  const [form, setForm] = useState(() => (isCreate ? newLevelForm() : null));
  const [initialSnapshot, setInitialSnapshot] = useState(() => (isCreate ? snapshotOf(form || newLevelForm()) : ''));
  const [expandedMissionId, setExpandedMissionId] = useState('');
  const [minorOpen, setMinorOpen] = useState(true);

  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState(false);
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const [titleError, setTitleError] = useState('');
  const [rewardError, setRewardError] = useState('');
  const [minorError, setMinorError] = useState('');
  const [missionErrors, setMissionErrors] = useState({});

  const level = useMemo(() => {
    if (isCreate || levelNumber == null) return null;
    const found = levels.find((item) => String(item.levelNumber) === String(levelNumber));
    return normalizeLevelForEditor(found || null);
  }, [isCreate, levels, levelNumber]);

  const dirty = Boolean(form) && Boolean(initialSnapshot) && snapshotOf(form) !== initialSnapshot;
  const confirmLeave = useUnsavedChangesGuard(isCreate ? !created && dirty : dirty);

  async function loadConfig() {
    const resolvedClubId = extractClubId();
    setClubId(resolvedClubId);
    if (!resolvedClubId) {
      if (isCreate) return;
      setLoadError('No se ha podido identificar tu local. Vuelve a iniciar sesión.');
      setLoadState('error');
      return;
    }
    if (isCreate) {
      // Tipos de premio del backend (si falla, se usa la lista local).
      apiJson(levelsUrl(resolvedClubId))
        .then((data) => {
          if (Array.isArray(data?.rewardTypes) && data.rewardTypes.length) setRewardTypes(data.rewardTypes);
        })
        .catch(() => {});
      return;
    }
    setLoadState('loading');
    setLoadError('');
    try {
      const data = await apiJson(levelsUrl(resolvedClubId));
      if (Array.isArray(data?.rewardTypes) && data.rewardTypes.length) setRewardTypes(data.rewardTypes);
      setLevels(Array.isArray(data?.levels) ? data.levels : []);
      setLoadState('ok');
    } catch (e) {
      setLevels([]);
      setLoadError(describePromotionsError(e, 'No se ha podido cargar el nivel. Inténtalo de nuevo.'));
      setLoadState('error');
    }
  }

  useEffect(() => {
    loadConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Al cargar (o guardar) el nivel, el formulario vuelve a ser el nivel guardado.
  useEffect(() => {
    if (isCreate || !level) return;
    const next = levelFormFromLevel(level, rewardTypes);
    setForm(next);
    setInitialSnapshot(snapshotOf(next));
    setExpandedMissionId('');
    setMissionErrors({});
    setRewardError('');
    setMinorError('');
    setTitleError('');
    setMinorOpen(minorRewardStatus(next.minorForm) === 'none');
  }, [isCreate, level, rewardTypes]);

  function update(changes) {
    setForm((prev) => ({ ...prev, ...changes }));
  }

  function updateRewardForm(changes) {
    setForm((prev) => ({ ...prev, rewardForm: { ...prev.rewardForm, ...changes } }));
    setRewardError('');
  }

  function updateMinorForm(changes) {
    setForm((prev) => ({ ...prev, minorForm: { ...prev.minorForm, ...changes } }));
    setMinorError('');
  }

  function clearMissionError(missionId) {
    setMissionErrors((prev) => {
      if (!prev[missionId]) return prev;
      const next = { ...prev };
      delete next[missionId];
      return next;
    });
  }

  function updateMission(missionId, changes) {
    setForm((prev) => ({ ...prev, missions: prev.missions.map((m) => (m.id === missionId ? { ...m, ...changes } : m)) }));
    clearMissionError(missionId);
  }

  function moveMission(missionId, delta) {
    setForm((prev) => {
      const from = prev.missions.findIndex((m) => m.id === missionId);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= prev.missions.length) return prev;
      const next = [...prev.missions];
      [next[from], next[to]] = [next[to], next[from]];
      return { ...prev, missions: next.map((m, idx) => ({ ...m, order: idx + 1 })) };
    });
  }

  function addMission() {
    const nextId = `mission-${Date.now()}`;
    const type = 'attend_event';
    setForm((prev) => ({
      ...prev,
      missions: [
        ...prev.missions,
        {
          id: nextId,
          isNew: true,
          type,
          title: '',
          details: '',
          description: '',
          target: '1',
          unit: DEFAULT_UNIT_BY_TYPE[type],
          params: {},
          order: prev.missions.length + 1,
          active: true,
          photoCriteria: '',
          photoCriteriaExclude: '',
        },
      ],
    }));
    setExpandedMissionId(nextId);
  }

  async function removeMission(mission) {
    const ok = await confirmDialog({
      title: '¿Eliminar esta misión?',
      message: isCreate
        ? `Se quitará «${(mission.title || '').trim() || 'Misión sin título'}» del nivel.`
        : `Se quitará «${(mission.title || '').trim() || 'Misión sin título'}» de este nivel cuando guardes los cambios.`,
      confirmText: 'Eliminar misión',
      danger: true,
    });
    if (!ok) return;
    setForm((prev) => ({
      ...prev,
      missions: prev.missions.filter((m) => m.id !== mission.id).map((m, idx) => ({ ...m, order: idx + 1 })),
    }));
    if (expandedMissionId === mission.id) setExpandedMissionId('');
    clearMissionError(mission.id);
  }

  async function discard() {
    const ok = await confirmDialog({
      title: '¿Descartar los cambios?',
      message: 'El nivel volverá a quedar como está guardado.',
      confirmText: 'Descartar',
      danger: true,
    });
    if (!ok || !level) return;
    const next = levelFormFromLevel(level, rewardTypes);
    setForm(next);
    setInitialSnapshot(snapshotOf(next));
    setNotice('');
    setConflict(false);
    setMissionErrors({});
    setRewardError('');
    setMinorError('');
    setTitleError('');
  }

  // Errores del servidor que señalan una misión concreta de este nivel.
  function missionErrorsFromServer(err) {
    const out = {};
    const missions = form.missions;
    const criteria = parsePhotoCriteriaError(err);
    if (criteria) {
      const target = missions.find(
        (m) => (!criteria.type || m.type === criteria.type) && (m.title || '').trim() === criteria.title.trim()
      );
      if (target) out[target.id] = criteria.message;
    }
    const problems = Array.isArray(err?.data?.problems) ? err.data.problems : [];
    for (const p of problems) {
      const match = String(p?.path || '').match(/^missions\.(\d+)\./);
      const mission = match ? missions[Number(match[1])] : null;
      if (mission && !out[mission.id]) out[mission.id] = 'Revisa los datos de esta misión.';
    }
    return out;
  }

  // Validación previa: nada vacío ni fuera de rango llega al servidor.
  function validate() {
    const nextTitleError = !isCreate && !form.title.trim() ? 'Escribe el nombre del nivel.' : '';
    const clientErrors = {};
    form.missions.forEach((mission) => {
      const problem = validateMission(mission);
      if (problem) clientErrors[mission.id] = problem;
    });
    const failingIds = Object.keys(clientErrors);
    const rewardProblem = validateRewardForm(form.rewardForm);
    // Premio para menores obligatorio si el nivel queda activo (como el backend).
    const minorProblem =
      validateMinorRewardForm(form.minorForm) ||
      (missingRequiredMinorReward(form.minorForm, form.status) ? MINOR_REWARD_REQUIRED_TEXT : '');
    setTitleError(nextTitleError);
    setRewardError(rewardProblem);
    setMinorError(minorProblem);
    setMissionErrors(clientErrors);
    if (minorProblem) setMinorOpen(true);
    if (!nextTitleError && !rewardProblem && !minorProblem && !failingIds.length) return true;
    if (failingIds.length) setExpandedMissionId(failingIds[0]);
    const parts = [];
    if (nextTitleError) parts.push('el nombre');
    if (rewardProblem) parts.push('el premio');
    if (minorProblem) parts.push('el premio para menores');
    if (failingIds.length === 1) parts.push('una misión');
    if (failingIds.length > 1) parts.push(`${failingIds.length} misiones`);
    setNotice(`${isCreate ? 'No se ha creado el nivel' : 'No se ha guardado nada'}: revisa ${parts.join(', ')} (marcado en rojo).`);
    return false;
  }

  async function handleCreate() {
    if (saving) return;
    const resolvedClubId = clubId || extractClubId();
    if (!resolvedClubId) {
      setNotice('No se ha podido identificar tu local. Vuelve a iniciar sesión.');
      return;
    }
    if (!validate()) return;
    setSaving(true);
    setNotice('');
    try {
      const data = await apiJson(levelsUrl(resolvedClubId));
      const currentLevels = Array.isArray(data?.levels) ? data.levels : [];
      const nextLevel = buildNewLevel(currentLevels, form);
      const saved = await apiJson(levelsUrl(resolvedClubId), {
        method: 'PUT',
        body: JSON.stringify({ levels: [...currentLevels, nextLevel] }),
      });
      assertLevelsSaved(saved, [nextLevel]);
      setCreated(true);
      toast.success('Nivel creado.');
      router.replace(`/promotions/${nextLevel.levelNumber}`);
    } catch (e) {
      if (isMinorRewardError(e)) {
        setMinorError(describePromotionsError(e));
        setMinorOpen(true);
      }
      setNotice(`No se ha creado el nivel. ${describePromotionsError(e)}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    if (!clubId || !level || saving) return;
    if (!validate()) return;
    const sent = serializeLevelForSave(level, form);
    setSaving(true);
    setConflict(false);
    setNotice('');
    try {
      // Solo este nivel: un problema en otro nivel no impide guardarlo.
      const data = await apiJson(levelUrl(clubId, level.levelNumber), {
        method: 'PUT',
        body: JSON.stringify({ level: sent }),
      });
      const [savedLevel] = assertLevelsSaved({ ok: data?.ok, levels: data?.level ? [data.level] : null }, [sent]);
      if (Array.isArray(data?.rewardTypes) && data.rewardTypes.length) setRewardTypes(data.rewardTypes);
      const savedNumber = savedLevel?.levelNumber ?? level.levelNumber;
      setLevels((prev) => prev.map((item) => (String(item.levelNumber) === String(savedNumber) ? savedLevel || item : item)));
      toast.success('Cambios guardados.');
    } catch (e) {
      if (e?.status === 409) {
        setConflict(true);
        setNotice(
          'Alguien de tu equipo ha guardado este nivel mientras lo editabas. Recarga para ver la versión más reciente (perderás los cambios que no has guardado).'
        );
        return;
      }
      const fromServer = missionErrorsFromServer(e);
      const ids = Object.keys(fromServer);
      if (ids.length) {
        setMissionErrors(fromServer);
        setExpandedMissionId(ids[0]);
      }
      const code = e?.data?.error || '';
      if (isMinorRewardError(e)) {
        setMinorError(describePromotionsError(e));
        setMinorOpen(true);
      } else if (String(e?.data?.field || '').startsWith('reward.') || /reward/.test(code)) {
        setRewardError(describePromotionsError(e));
      }
      if (code === 'level_title_required') setTitleError('Escribe el nombre del nivel.');
      setNotice(`No se han guardado los cambios. ${describePromotionsError(e)}`);
    } finally {
      setSaving(false);
    }
  }

  async function reloadAfterConflict() {
    setConflict(false);
    setNotice('');
    await loadConfig();
  }

  const back = { href: '/promotions', label: 'Promociones' };

  if (loadState === 'loading' || (!isCreate && loadState === 'ok' && level && !form)) {
    return (
      <div className="nv-stack" aria-busy="true">
        <PageHeader back={back} title="Cargando nivel…" />
        <Card><Skeleton lines={4} /></Card>
        <Card><Skeleton lines={3} /></Card>
      </div>
    );
  }

  if (loadState === 'error') {
    return (
      <div className="nv-stack">
        <PageHeader back={back} title="Nivel" />
        <Card><ErrorState title="No se ha podido cargar el nivel" message={loadError} onRetry={loadConfig} /></Card>
      </div>
    );
  }

  if (!isCreate && !level) {
    return (
      <div className="nv-stack">
        <PageHeader back={back} title="Nivel no encontrado" />
        <Card>
          <EmptyState
            title="Este nivel no existe o se ha eliminado"
            action={<Button variant="secondary" href="/promotions">Volver a promociones</Button>}
          />
        </Card>
      </div>
    );
  }

  const { rewardForm, minorForm, missions } = form;
  const autoTitle = autoRewardTitle(rewardForm.type, Number(rewardForm.value));
  const minorStatus = minorRewardStatus(minorForm);
  const active = form.status === 'active';
  const saveError = conflict ? 'Otra persona ha guardado este nivel. Recárgalo arriba.' : notice ? 'No se ha guardado: revisa el aviso de arriba.' : '';

  return (
    <div className="nv-stack nv-level-editor">
      <PageHeader
        back={back}
        title={isCreate ? 'Crear nivel' : form.title.trim() || level.title || `Nivel ${level.levelNumber}`}
        subtitle={
          isCreate ? (
            'Elige las misiones que tiene que cumplir el cliente y el premio que consigue.'
          ) : (
            <>
              Nivel {level.levelNumber} · {plural(missions.length, 'misión', 'misiones')} ·{' '}
              <Badge tone={active ? 'success' : 'neutral'}>{levelStatusLabel(form.status)}</Badge>
            </>
          )
        }
      />

      {notice && (
        <div role="alert" className="nv-notice nv-notice-error nv-notice-row">
          <span>{notice}</span>
          {conflict && <Button variant="secondary" size="sm" onClick={reloadAfterConflict}>Recargar el nivel</Button>}
        </div>
      )}

      <Card title="Datos del nivel">
        <div className="nv-stack">
          <Input
            label="Nombre del nivel"
            value={form.title}
            onChange={(e) => {
              update({ title: e.target.value });
              setTitleError('');
            }}
            placeholder="Ej.: Nivel 1 — Primera noche"
            error={titleError || undefined}
          />
          <Textarea
            label="Descripción"
            value={form.description}
            onChange={(e) => update({ description: e.target.value })}
            placeholder="Ej.: Tu primera noche en el local: ven, escanea el QR y llévate un chupito."
            rows={3}
          />
          <div className="nv-field">
            <span className="nv-label">Estado</span>
            <Switch checked={active} onChange={(on) => update({ status: on ? 'active' : 'paused' })} label="Activo" />
            <p className="nv-hint" style={{ margin: 0 }}>
              {active
                ? 'Los clientes pueden ver y completar este nivel en la app.'
                : 'Pausado: los clientes no lo ven en la app hasta que lo actives.'}
            </p>
          </div>
        </div>
      </Card>

      <Card title="Premio" subtitle="Lo que consigue el cliente al completar todas las misiones.">
        <div className="nv-stack">
          {rewardError && <p role="alert" className="nv-notice nv-notice-error" style={{ margin: 0 }}>{rewardError}</p>}
          <div className="nv-form-row nv-form-row-2">
            <Select label="Tipo de premio" value={rewardForm.type} onChange={(e) => updateRewardForm({ type: e.target.value })}>
              {rewardTypes.map((r) => <option key={r.type} value={r.type}>{r.label}</option>)}
            </Select>
            {rewardForm.type !== 'custom' && (
              <Input
                label="Cantidad"
                type="text"
                inputMode="numeric"
                value={rewardForm.value}
                onChange={(e) => updateRewardForm({ value: sanitizeTargetInput(e.target.value).slice(0, 3) })}
                hint={`De ${REWARD_VALUE_MIN} a ${REWARD_VALUE_MAX}`}
              />
            )}
          </div>
          <Input
            label={rewardForm.type === 'custom' ? 'Nombre del premio' : 'Nombre del premio (opcional)'}
            required={rewardForm.type === 'custom'}
            value={rewardForm.title}
            maxLength={REWARD_TITLE_MAX}
            onChange={(e) => updateRewardForm({ title: e.target.value })}
            placeholder={rewardForm.type === 'custom' ? 'Ej.: Camiseta del local' : autoTitle}
            hint={rewardForm.type !== 'custom' ? `Si lo dejas vacío se mostrará «${autoTitle}».` : undefined}
          />
        </div>
      </Card>

      <section className={`nv-card nv-collapse${minorError ? ' is-error' : ''}`}>
        <button
          type="button"
          className="nv-collapse-head"
          aria-expanded={minorOpen}
          aria-controls="level-minor-body"
          onClick={() => setMinorOpen((v) => !v)}
        >
          <span className="nv-collapse-title">
            <span className="nv-card-title">Premio para menores</span>
            <span className="nv-card-subtitle">
              {minorStatus === 'minor'
                ? `Menores de 18: ${minorForm.title.trim()}`
                : minorStatus === 'standard'
                  ? 'Menores de 18: reciben el premio normal'
                  : <span className={active ? 'nv-chip-error' : 'nv-chip-warn'}>{active ? 'Falta el premio para menores' : 'Sin premio para menores'}</span>}
            </span>
          </span>
          <span className="nv-collapse-icon" aria-hidden="true">{minorOpen ? '−' : '+'}</span>
        </button>
        {minorOpen && (
          <div id="level-minor-body" className="nv-collapse-body">
            <MinorRewardFields
              idPrefix={isCreate ? 'minor-new' : `minor-${level.levelNumber}`}
              value={minorForm}
              onChange={updateMinorForm}
              error={minorError}
              onUseTemplate={() => updateMinorForm(minorRewardTemplate(isCreate ? 1 : level.levelNumber))}
            />
          </div>
        )}
      </section>

      <Card
        title="Misiones"
        subtitle="El cliente consigue el premio cuando completa todas, en este orden."
        actions={<Button variant="secondary" size="sm" onClick={addMission}>+ Añadir misión</Button>}
      >
        {missions.length === 0 ? (
          <p className="nv-muted" style={{ margin: 0 }}>
            Este nivel no tiene misiones: el cliente lo completará en cuanto llegue a él. Añade una con «+ Añadir misión».
          </p>
        ) : (
          <ol className="nv-missions">
            {missions.map((mission, index) => (
              <MissionEditorRow
                key={mission.id}
                mission={mission}
                index={index}
                total={missions.length}
                expanded={expandedMissionId === mission.id}
                error={missionErrors[mission.id]}
                onToggle={() => setExpandedMissionId((cur) => (cur === mission.id ? '' : mission.id))}
                onChange={(changes) => updateMission(mission.id, changes)}
                onMove={(delta) => moveMission(mission.id, delta)}
                onRemove={() => removeMission(mission)}
              />
            ))}
          </ol>
        )}
      </Card>

      {isCreate ? (
        <SaveBar
          visible={!created}
          message="El nivel no se crea hasta que lo guardes."
          saving={saving}
          onDiscard={async () => { if (await confirmLeave()) router.push('/promotions'); }}
          discardLabel="Cancelar"
          onSave={handleCreate}
          saveLabel="Crear nivel"
          savingLabel="Creando…"
          error={saveError}
        />
      ) : (
        <SaveBar visible={dirty} saving={saving} onDiscard={discard} onSave={handleSave} error={saveError} />
      )}
    </div>
  );
}
