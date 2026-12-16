'use client';
// Estilos musicales del evento: los elegidos como chips (✕ para quitar), un
// buscador con sugerencias mientras escribes y 5 «Populares» para añadir de un toque.
// Controlado: value = array de géneros (el mismo que va en el payload) y onChange.
// Añadir pone el género al final y quitar lo saca, como hacían las casillas.
import { useId, useMemo, useState } from 'react';

// Lista amplia y ordenada alfabéticamente (la misma que antes tenía EventForm).
export const ALL_GENRES = [
  'Afro', 'Afrobeat', 'Afrobeats', 'Amapiano',
  'Ambient', 'Bass House', 'Big Room', 'Breakbeat', 'Breaks',
  'Commercial', 'Dancehall', 'Dembow', 'Deep House', 'Disco', 'Drum & Bass',
  'Dubstep', 'EDM', 'Electro', 'Funk', 'Garage', 'Hardcore', 'Hardstyle',
  'Hip-Hop', 'House', 'Indie Dance', 'J-Pop', 'K-Pop', 'Latin',
  'Lo-Fi', 'Melodic Techno', 'Minimal / Deep Tech', 'Nu-Disco',
  'Pop', 'Progressive House', 'Psytrance', 'R&B', 'Rap', 'Reggaeton',
  'Salsa', 'Synthwave', 'Tech House', 'Techno', 'Trap', 'Trance',
  'UK Garage', 'Bachata', 'Merengue', 'Chillout', 'Soul',
].sort((a, b) => a.localeCompare(b));

const POPULAR = ['Reggaeton', 'Techno', 'House', 'Tech House', 'Commercial'];
const MAX_SUGGESTIONS = 8;
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function GenrePicker({ value = [], onChange }) {
  const selected = Array.isArray(value) ? value : [];
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = `g${useId().replace(/:/g, '')}`;

  const suggestions = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return [];
    return ALL_GENRES.filter((g) => !selected.includes(g) && norm(g).includes(q)).slice(0, MAX_SUGGESTIONS);
  }, [query, selected]);

  const add = (g) => {
    if (!selected.includes(g)) onChange?.([...selected, g]);
    setQuery('');
    setActive(0);
  };
  const remove = (g) => onChange?.(selected.filter((c) => c !== g));

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, suggestions.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') {
      // Enter no envía el formulario: añade la sugerencia marcada.
      e.preventDefault();
      if (suggestions[active]) add(suggestions[active]);
    } else if (e.key === 'Escape') { setOpen(false); }
  };

  const popular = POPULAR.filter((g) => !selected.includes(g));
  const showList = open && suggestions.length > 0;

  return (
    <div className="nv-genres">
      {selected.length > 0 ? (
        <ul className="nv-chips" aria-label="Estilos elegidos">
          {selected.map((g) => (
            <li key={g}>
              <span className="nv-chip is-selected">
                {g}
                <button type="button" className="nv-chip-x" onClick={() => remove(g)} aria-label={`Quitar ${g}`}>✕</button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="nv-small nv-muted" style={{ margin: 0 }}>Aún no has elegido ningún estilo.</p>
      )}

      <div className="nv-combobox">
        <label className="nv-label" htmlFor={`${listId}-input`}>Buscar estilo</label>
        <input
          id={`${listId}-input`}
          className="nv-input"
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && suggestions[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          value={query}
          placeholder="Escribe: techno, reggaeton, house…"
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        {showList && (
          <ul id={listId} role="listbox" className="nv-combobox-list" aria-label="Sugerencias">
            {suggestions.map((g, i) => (
              <li
                key={g}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={`nv-combobox-option${i === active ? ' is-active' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); add(g); }}
                onMouseEnter={() => setActive(i)}
              >
                {g}
              </li>
            ))}
          </ul>
        )}
        {open && query.trim() && suggestions.length === 0 && (
          <p className="nv-hint">No hay ningún estilo con ese nombre. Puedes añadirlo en «Otras categorías».</p>
        )}
      </div>

      {popular.length > 0 && (
        <div className="nv-genres-popular">
          <span className="nv-small nv-muted">Populares</span>
          <ul className="nv-chips">
            {popular.map((g) => (
              <li key={g}>
                <button type="button" className="nv-chip" onClick={() => add(g)} aria-label={`Añadir ${g}`}>+ {g}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
