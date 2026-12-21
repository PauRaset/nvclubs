'use client';

// Promociones: los niveles del club. Cada nivel es una promoción: el cliente
// completa sus misiones y consigue el premio.
// Guardado (lib/promotionLevels.js, igual que antes):
//  - Pausar/Activar: PUT …/levels/:n con el nivel tal como se cargó y el estado
//    nuevo (lo mismo que enviaba el editor al cambiar solo «Estado»).
//  - Eliminar: PUT …/levels con los demás niveles.
//  - Premios para menores (plantilla): PUT …/levels/:n solo con esos dos campos.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import RequireClub from '@/components/RequireClub';
import MinorRewardFields from '@/components/MinorRewardFields';
import { toast, confirmDialog } from '@/components/Toast';
import { Badge, Button, Card, EmptyState, ErrorState, Menu, PageHeader, SaveBar, Skeleton } from '@/components/ui';
import { assertLevelsSaved, parsePhotoCriteriaError } from '@/lib/photoCriteria';
import { autoRewardTitle, describePromotionsError, FALLBACK_REWARD_TYPES, levelStatusLabel } from '@/lib/promotionsCatalog';
import {
  apiJson,
  byLevelNumber,
  extractClubId,
  levelsAfterDelete,
  levelsUrl,
  levelUrl,
  levelWithStatus,
} from '@/lib/promotionLevels';
import useUnsavedChangesGuard from '@/lib/useUnsavedChangesGuard';
import {
  MINOR_REWARD_HELP,
  MINOR_REWARD_REQUIRED_TEXT,
  minorFormFromLevel,
  minorRewardRequiredLevels,
  minorRewardStatus,
  missingRequiredMinorReward,
  minorRewardPayload,
  minorRewardTemplate,
  validateMinorRewardForm,
} from '@/lib/minorRewards';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function rewardText(level) {
  const title = String(level.reward?.title || '').trim();
  return title || autoRewardTitle(level.reward?.type, level.reward?.value) || 'Sin premio definido';
}

export default function PromotionsPage() {
  const router = useRouter();
  const [clubId, setClubId] = useState('');
  const [levels, setLevels] = useState([]);
  const [rewardTypes, setRewardTypes] = useState(FALLBACK_REWARD_TYPES);
  const [status, setStatus] = useState('loading'); // loading | ok | error
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyLevel, setBusyLevel] = useState('');
  // Propuestas de premio para menores sin guardar: { [levelNumber]: { title, description, minorsAllowed } }
  const [minorDrafts, setMinorDrafts] = useState({});
  const [minorDraftErrors, setMinorDraftErrors] = useState({});
  const [savingMinor, setSavingMinor] = useState(false);
  const draftCount = Object.keys(minorDrafts).length;
  // Avisa al salir (enlaces del portal o cerrar la pestaña) con propuestas sin guardar.
  useUnsavedChangesGuard(draftCount > 0);

  const load = useCallback(async () => {
    const resolvedClubId = extractClubId();
    setClubId(resolvedClubId);
    if (!resolvedClubId) {
      setLoadError('No se ha podido identificar tu local. Vuelve a iniciar sesión.');
      setStatus('error');
      return;
    }
    setStatus('loading');
    setLoadError('');
    try {
      const data = await apiJson(levelsUrl(resolvedClubId));
      if (Array.isArray(data?.rewardTypes) && data.rewardTypes.length) setRewardTypes(data.rewardTypes);
      setLevels(Array.isArray(data?.levels) ? data.levels : []);
      setStatus('ok');
    } catch (e) {
      setLevels([]);
      setLoadError(describePromotionsError(e, 'No se han podido cargar las promociones. Inténtalo de nuevo.'));
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleDeleteLevel(levelNumber) {
    if (!clubId) return;
    const confirmed = await confirmDialog({
      title: `Eliminar nivel ${levelNumber}`,
      message: 'Esta acción no se puede deshacer.',
      confirmText: 'Eliminar',
      danger: true,
    });
    if (!confirmed) return;

    setBusyLevel(String(levelNumber));
    setActionError('');
    try {
      const nextLevels = levelsAfterDelete(levels, levelNumber);
      const data = await apiJson(levelsUrl(clubId), {
        method: 'PUT',
        body: JSON.stringify({ levels: nextLevels }),
      });
      setLevels(assertLevelsSaved(data, nextLevels));
      // Su propuesta de premio para menores (si la había) ya no tiene nivel.
      setMinorDrafts((prev) => {
        if (!prev[levelNumber]) return prev;
        const next = { ...prev };
        delete next[levelNumber];
        return next;
      });
      toast.success('Nivel eliminado.');
    } catch (e) {
      const criteriaError = parsePhotoCriteriaError(e);
      setActionError(
        `No se ha podido eliminar el nivel. ${describePromotionsError(e)}` +
          (criteriaError ? ' Corrígelo desde la edición de ese nivel.' : '')
      );
    } finally {
      setBusyLevel('');
    }
  }

  // Nivel que no se puede activar sin premio para menores: se abre su propuesta
  // (vacía) marcada en rojo para rellenarla ahí mismo.
  function requireMinorReward(levelNumbers, { activating = false } = {}) {
    const text = `${MINOR_REWARD_REQUIRED_TEXT}${activating ? ' Guárdalo y vuelve a activarlo.' : ''}`;
    setMinorDrafts((prev) => {
      const next = { ...prev };
      for (const n of levelNumbers) if (!next[n]) next[n] = { title: '', description: '', minorsAllowed: false };
      return next;
    });
    setMinorDraftErrors((prev) => {
      const next = { ...prev };
      for (const n of levelNumbers) next[n] = text;
      return next;
    });
    setActionError(
      levelNumbers.length === 1
        ? `Nivel ${levelNumbers[0]}: falta el premio para menores (marcado en rojo).`
        : `Niveles ${levelNumbers.join(', ')}: falta el premio para menores (marcados en rojo).`
    );
  }

  async function handleToggleStatus(level) {
    if (!clubId) return;
    const nextStatus = level.status === 'active' ? 'paused' : 'active';
    // Activar exige premio para menores (el backend respondería 400): se avisa antes.
    if (nextStatus === 'active' && missingRequiredMinorReward(minorFormFromLevel(level), 'active')) {
      requireMinorReward([Number(level.levelNumber)], { activating: true });
      return;
    }
    const sent = levelWithStatus(level, nextStatus, rewardTypes);
    setBusyLevel(String(level.levelNumber));
    setActionError('');
    try {
      const data = await apiJson(levelUrl(clubId, level.levelNumber), {
        method: 'PUT',
        body: JSON.stringify({ level: sent }),
      });
      const [savedLevel] = assertLevelsSaved({ ok: data?.ok, levels: data?.level ? [data.level] : null }, [sent]);
      setLevels((prev) => prev.map((item) => (String(item.levelNumber) === String(level.levelNumber) ? savedLevel || item : item)));
      toast.success(nextStatus === 'active' ? `Nivel ${level.levelNumber} activado.` : `Nivel ${level.levelNumber} pausado.`);
    } catch (e) {
      if (e?.status === 409) {
        setActionError('Alguien de tu equipo ha cambiado este nivel hace un momento. Hemos recargado la lista: vuelve a intentarlo.');
        load();
        return;
      }
      const missing = minorRewardRequiredLevels(e);
      if (missing.length) {
        requireMinorReward(missing, { activating: nextStatus === 'active' });
        return;
      }
      setActionError(`No se ha podido cambiar el estado del nivel ${level.levelNumber}. ${describePromotionsError(e)}`);
    } finally {
      setBusyLevel('');
    }
  }

  // Niveles sin premio para menores (ni premio normal apto): los que rellena la plantilla.
  const levelsWithoutMinorReward = levels.filter((level) => minorRewardStatus(minorFormFromLevel(level)) === 'none');

  function fillMinorTemplate() {
    const targets = levelsWithoutMinorReward.filter((level) => !minorDrafts[level.levelNumber]);
    if (!targets.length) return;
    setMinorDrafts((prev) => {
      const next = { ...prev };
      for (const level of targets) {
        next[level.levelNumber] = { ...minorRewardTemplate(level.levelNumber), minorsAllowed: false };
      }
      return next;
    });
    setActionError('');
  }

  function updateMinorDraft(levelNumber, changes) {
    setMinorDrafts((prev) => ({ ...prev, [levelNumber]: { ...prev[levelNumber], ...changes } }));
    setMinorDraftErrors((prev) => {
      if (!prev[levelNumber]) return prev;
      const next = { ...prev };
      delete next[levelNumber];
      return next;
    });
  }

  async function discardMinorDrafts() {
    const ok = await confirmDialog({
      title: '¿Descartar las propuestas?',
      message: 'Se quitarán las propuestas de premio para menores que no has guardado.',
      confirmText: 'Descartar',
      danger: true,
    });
    if (!ok) return;
    setMinorDrafts({});
    setMinorDraftErrors({});
  }

  async function saveMinorDrafts() {
    if (!clubId || savingMinor) return;
    const entries = Object.entries(minorDrafts);
    const clientErrors = {};
    for (const [levelNumber, form] of entries) {
      // Una propuesta vacía no añadiría nada: premio o casilla, en todos los niveles.
      const problem =
        validateMinorRewardForm(form) ||
        (missingRequiredMinorReward(form, 'active') ? MINOR_REWARD_REQUIRED_TEXT : '');
      if (problem) clientErrors[levelNumber] = problem;
    }
    setMinorDraftErrors(clientErrors);
    if (Object.keys(clientErrors).length) {
      setActionError('No se ha guardado nada: revisa los premios para menores marcados en rojo.');
      return;
    }

    setSavingMinor(true);
    setActionError('');
    const failed = {};
    const savedLevels = [];
    // Nivel a nivel y solo estos dos campos: el backend conserva el resto del nivel.
    for (const [levelNumber, form] of entries) {
      try {
        const data = await apiJson(levelUrl(clubId, levelNumber), {
          method: 'PUT',
          body: JSON.stringify({ level: { levelNumber: Number(levelNumber), ...minorRewardPayload(form) } }),
        });
        if (!data?.ok || !data?.level) throw new Error('El servidor no ha confirmado el guardado.');
        savedLevels.push(data.level);
      } catch (e) {
        // 400 minor_reward_required: el mensaje del backend, en ese nivel.
        failed[levelNumber] = minorRewardRequiredLevels(e).length
          ? e?.data?.message || MINOR_REWARD_REQUIRED_TEXT
          : describePromotionsError(e);
      }
    }

    if (savedLevels.length) {
      setLevels((prev) =>
        prev.map((level) => savedLevels.find((l) => Number(l.levelNumber) === Number(level.levelNumber)) || level)
      );
    }
    setMinorDrafts((prev) => {
      const next = {};
      for (const key of Object.keys(failed)) if (prev[key]) next[key] = prev[key];
      return next;
    });
    setMinorDraftErrors(failed);
    const failedCount = Object.keys(failed).length;
    if (failedCount) {
      setActionError(
        `Guardados ${savedLevels.length} de ${entries.length}. ${failedCount === 1 ? 'Un nivel no se ha guardado' : `${failedCount} niveles no se han guardado`}: revisa los marcados en rojo.`
      );
    } else {
      toast.success(savedLevels.length === 1 ? 'Premio para menores guardado.' : `Premios para menores guardados en ${savedLevels.length} niveles.`);
    }
    setSavingMinor(false);
  }

  const sorted = [...levels].sort(byLevelNumber);
  const pendingTemplate = levelsWithoutMinorReward.filter((level) => !minorDrafts[level.levelNumber]).length;

  return (
    <RequireClub>
      <div className="nv-stack">
        <PageHeader
          title="Promociones"
          subtitle="Cada nivel es una promoción: el cliente completa sus misiones y consigue el premio."
          actions={
            <>
              <Button variant="secondary" href="/promotions/redemptions">Canjes</Button>
              <Button href="/promotions/new">Crear nivel</Button>
            </>
          }
        />

        {status === 'ok' && pendingTemplate > 0 && (
          <div className="nv-notice nv-notice-warn nv-notice-row" role="note">
            <span>
              {levelsWithoutMinorReward.length === 1
                ? '1 nivel no tiene premio para menores de 18.'
                : `${levelsWithoutMinorReward.length} niveles no tienen premio para menores de 18.`}{' '}
              {MINOR_REWARD_HELP}.
            </span>
            <Button variant="secondary" size="sm" onClick={fillMinorTemplate} disabled={savingMinor}>
              Rellenar con plantilla para menores
            </Button>
          </div>
        )}

        {actionError && (
          <p role="alert" className="nv-notice nv-notice-error" style={{ margin: 0 }}>{actionError}</p>
        )}

        {status === 'loading' ? (
          <Card padding="none" aria-busy="true">
            <ul className="nv-levels" aria-label="Cargando niveles">
              {Array.from({ length: 3 }).map((_, i) => (
                <li key={i} className="nv-level">
                  <Skeleton width={36} height={36} radius={999} />
                  <div className="nv-level-main"><Skeleton width="40%" height={16} /><Skeleton width="65%" height={12} style={{ marginTop: 8 }} /></div>
                </li>
              ))}
            </ul>
          </Card>
        ) : status === 'error' ? (
          <Card>
            <ErrorState title="No se han podido cargar las promociones" message={loadError} onRetry={load} />
          </Card>
        ) : sorted.length === 0 ? (
          <Card>
            <EmptyState
              title="Todavía no hay niveles"
              description="Crea el primero: elige las misiones que tiene que cumplir el cliente y el premio que consigue."
              action={<Button href="/promotions/new">Crear nivel</Button>}
            />
          </Card>
        ) : (
          <Card padding="none">
            <ul className="nv-levels">
              {sorted.map((level) => {
                const n = level.levelNumber;
                const active = level.status === 'active';
                const missions = Array.isArray(level.missions) ? level.missions.length : 0;
                const noMinor = minorRewardStatus(minorFormFromLevel(level)) === 'none';
                const busy = busyLevel === String(n);
                // En rojo: activo sin premio para menores, o con error al guardarlo.
                const missingMinor = active && noMinor && !minorDrafts[n];
                const isError = Boolean(minorDraftErrors[n]) || missingMinor;
                return (
                  <li key={level.id || `${n}`} className={`nv-level${isError ? ' is-error' : ''}`} aria-busy={busy || undefined}>
                    <span className="nv-level-num" aria-hidden="true">{n}</span>
                    <div className="nv-level-main">
                      <div className="nv-level-title">
                        <Link href={`/promotions/${n}`} className="nv-level-link">
                          <span className="nv-visually-hidden">Nivel {n}: </span>{level.title || `Nivel ${n}`}
                        </Link>
                        <Badge tone={active ? 'success' : 'neutral'}>{levelStatusLabel(level.status)}</Badge>
                      </div>
                      <div className="nv-level-meta">
                        <span>Premio: <strong>{rewardText(level)}</strong></span>
                        <span aria-hidden="true">·</span>
                        <span>{plural(missions, 'misión', 'misiones')}</span>
                        {noMinor && !minorDrafts[n] && (
                          <span className={active ? 'nv-chip-error' : 'nv-chip-warn'}>
                            {active ? 'Falta el premio para menores' : 'Sin premio para menores'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="nv-level-menu">
                      {busy && <span className="nv-btn-spinner" aria-label="Guardando" />}
                      <Menu
                        label={`Más acciones del nivel ${n}`}
                        items={[
                          { label: 'Editar', onSelect: () => router.push(`/promotions/${n}`) },
                          { label: active ? 'Pausar' : 'Activar', onSelect: () => handleToggleStatus(level), disabled: busy },
                          { label: 'Eliminar', danger: true, onSelect: () => handleDeleteLevel(n), disabled: busy },
                        ]}
                      />
                    </div>
                    {minorDrafts[n] && (
                      <div className="nv-level-draft">
                        <MinorRewardFields
                          idPrefix={`minor-draft-${n}`}
                          value={minorDrafts[n]}
                          onChange={(changes) => updateMinorDraft(n, changes)}
                          error={minorDraftErrors[n] || ''}
                          draft
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        <SaveBar
          visible={draftCount > 0}
          message={draftCount === 1 ? '1 propuesta sin guardar' : `${draftCount} propuestas sin guardar`}
          saving={savingMinor}
          onDiscard={discardMinorDrafts}
          onSave={saveMinorDrafts}
          saveLabel="Guardar premios para menores"
        />
      </div>
    </RequireClub>
  );
}
