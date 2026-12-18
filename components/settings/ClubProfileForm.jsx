'use client';
// «Perfil del club» en Club y ajustes: avatar, nombre visible, usuario e Instagram.
// Misma lógica que la antigua /profile: getMe → updateMe → uploadAvatar (si hay
// foto nueva) → getMe y setSession con el usuario actualizado.
// PATCH /api/users/me: { username, entityName, instagram }. instagram va tal cual
// lo escribe el club (el backend lo normaliza y lo guarda como URL); vacío ("")
// lo borra; no válido -> 400 invalid_instagram con su message. GET /api/users/me
// devuelve instagram (la URL guardada) y el nombre visible en entName.
import { useEffect, useMemo, useState } from 'react';
import { getUser, setSession } from '@/lib/apiClient';
import { getMe, updateMe, uploadAvatar } from '@/lib/userApi';
import { toast } from '@/components/Toast';
import { Button, Card, Input, Skeleton } from '@/components/ui';

export function normalizeInstagram(input) {
  if (!input) return { handle: '', url: '' };
  let v = String(input).trim();
  try {
    if (v.startsWith('http')) {
      const u = new URL(v);
      if (u.hostname.includes('instagram.com')) {
        const h = u.pathname.split('/').filter(Boolean)[0] || '';
        return h ? { handle: h.replace(/^@/, ''), url: `https://instagram.com/${h}` } : { handle: '', url: '' };
      }
    }
  } catch { /* se trata como texto */ }
  v = v.replace(/^@/, '');
  if (!v) return { handle: '', url: '' };
  return { handle: v, url: `https://instagram.com/${v}` };
}

function mapUser(u) {
  // Solo el instagram de GET /api/users/me (instagramId es un campo reservado del backend).
  const ig = String(u.instagram || '');
  return {
    username: u.username || u.name || '',
    entityName: u.entityName || u.entName || '',
    email: u.email || '',
    profilePicture: u.profilePictureUrl || u.profilePicture || '',
    instagram: normalizeInstagram(ig).handle || ig || '',
  };
}

const EMPTY = { username: '', entityName: '', email: '', profilePicture: '', instagram: '' };

export default function ClubProfileForm({ onLoaded }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ tone: '', text: '', login: false });
  const [igError, setIgError] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [initial, setInitial] = useState(EMPTY);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState('');

  const { handle: igHandle, url: igUrl } = useMemo(() => normalizeInstagram(form.instagram), [form.instagram]);
  const dirty = Boolean(avatarFile) || ['username', 'entityName', 'instagram'].some((k) => form[k] !== initial[k]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const r = await getMe();
      let u = null;
      if (r.ok) u = r.data;
      else if (r.status === 401) {
        if (!cancelled) setMessage({ tone: 'error', text: 'Tu sesión ha caducado. Vuelve a iniciar sesión.', login: true });
      } else {
        u = getUser();
        if (!u && !cancelled) setMessage({ tone: 'error', text: 'No se pudieron cargar los datos de perfil.', login: false });
      }
      if (u && !cancelled) {
        const mapped = mapUser(u);
        setForm(mapped);
        setInitial(mapped);
        setAvatarPreview(mapped.profilePicture || '');
        onLoaded?.(mapped);
      }
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
    // onLoaded solo se usa al cargar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    if (name === 'instagram') setIgError('');
  };

  function onPick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setAvatarFile(f);
    setAvatarPreview(URL.createObjectURL(f));
  }

  function discard() {
    setForm(initial);
    setAvatarFile(null);
    setAvatarPreview(initial.profilePicture || '');
    setMessage({ tone: '', text: '', login: false });
    setIgError('');
  }

  async function onSave(e) {
    e.preventDefault();
    setSaving(true);
    setMessage({ tone: '', text: '', login: false });
    setIgError('');

    const r1 = await updateMe({
      username: form.username,
      entityName: form.entityName,
      // Tal cual (el backend lo normaliza); vacío -> "" para borrarlo.
      instagram: form.instagram.trim(),
    });
    if (!r1.ok) {
      setSaving(false);
      if (r1.status === 401) setMessage({ tone: 'error', text: 'Sesión caducada. Por favor, inicia sesión de nuevo.', login: true });
      else if (r1.data?.error === 'invalid_instagram') setIgError(r1.data?.message || 'El usuario o enlace de Instagram no es válido.');
      else setMessage({ tone: 'error', text: r1.data?.message || `Error al guardar (HTTP ${r1.status})`, login: false });
      return;
    }

    let avatarFailed = false;
    if (avatarFile) {
      const up = await uploadAvatar(avatarFile).catch(() => ({ ok: false }));
      avatarFailed = !up.ok;
    }

    const r2 = await getMe();
    if (r2.ok) {
      const newUser = r2.data;
      setSession(localStorage.getItem('nv_token'), newUser);
      const mapped = mapUser(newUser);
      setForm(mapped);
      setInitial(mapped);
      setAvatarPreview(mapped.profilePicture || avatarPreview);
    }
    setAvatarFile(null);
    setSaving(false);

    if (avatarFailed) {
      // Los datos sí se guardaron; la foto no. No se dice «Perfil actualizado».
      const text = 'Tus datos se han guardado, pero la foto de perfil no se ha podido subir. Vuelve a intentarlo.';
      setMessage({ tone: 'error', text, login: false });
      toast.error(text);
      return;
    }
    toast.success('Perfil actualizado correctamente.');
  }

  if (loading) return <Card title="Perfil del club"><Skeleton lines={5} /></Card>;

  const shownName = form.entityName || form.username || 'Tu club';

  return (
    <Card title="Perfil del club" subtitle="Así te ven los asistentes en NightVibe.">
      <form onSubmit={onSave} className="nv-profile-form">
        <div className="nv-profile-avatar">
          <div className="nv-avatar-xl" aria-hidden={!avatarPreview}>
            {avatarPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarPreview} alt={`Avatar de ${shownName}`} />
            ) : (
              <span>{shownName.slice(0, 1).toUpperCase()}</span>
            )}
          </div>
          <div className="nv-profile-avatar-meta">
            <strong>{shownName}</strong>
            <label className="nv-btn nv-btn-secondary nv-btn-sm nv-file-btn">
              Cambiar avatar
              <input type="file" accept="image/*" onChange={onPick} className="nv-visually-hidden" />
            </label>
            <span className="nv-hint">Imagen cuadrada en JPG, PNG o WebP.</span>
          </div>
        </div>

        <div className="nv-form-grid">
          <Input label="Nombre visible" name="entityName" value={form.entityName} onChange={onChange} hint="El nombre del club que ve el público." />
          <Input label="Usuario" name="username" value={form.username} onChange={onChange} required />
          <div className="nv-field-with-link">
            <Input
              label="Instagram"
              name="instagram"
              value={form.instagram}
              onChange={onChange}
              placeholder="@tuusuario o https://instagram.com/tuusuario"
              error={igError || undefined}
            />
            {igUrl && !igError && (
              <a href={igUrl} target="_blank" rel="noopener noreferrer" className="nv-small nv-link-accent">
                Ver @{igHandle} en Instagram ↗
              </a>
            )}
          </div>
        </div>

        {message.text && (
          <div role="alert" className={`nv-notice ${message.tone === 'error' ? 'nv-notice-error' : ''}`}>
            {message.text}{' '}
            {message.login && <a href="/login" className="nv-link-accent">Iniciar sesión</a>}
          </div>
        )}

        <div className="nv-form-actions">
          {dirty && <Button variant="ghost" onClick={discard} disabled={saving}>Descartar cambios</Button>}
          <Button type="submit" loading={saving} disabled={saving || !dirty}>Guardar cambios</Button>
        </div>
      </form>
    </Card>
  );
}
