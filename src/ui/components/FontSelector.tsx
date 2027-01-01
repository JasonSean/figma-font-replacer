import { useText } from '../language';
import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FontFamily } from '../../types';
export function FontSelector({
  label,
  value,
  onChange,
  fonts,
  disabled,
  source = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  fonts: FontFamily[];
  disabled: boolean;
  source?: boolean;
}) {
  const { t } = useText();
  const id = useId();
  const selected = fonts.find((f) => f.family === value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [editing, setEditing] = useState(false);
  const search = selected && !editing ? '' : value.trim().toLowerCase();
  const matches = open
    ? fonts
        .filter((f) => {
          const name = f.family.toLowerCase();
          return search.length === 1 ? name.startsWith(search) : name.includes(search);
        })
        .sort(
          (a, b) =>
            Number(b.family.toLowerCase().startsWith(search)) -
            Number(a.family.toLowerCase().startsWith(search)),
        )
    : [];
  const pick = (family: string) => {
    setEditing(false);
    onChange(family);
    setOpen(false);
    setActive(-1);
  };
  return (
    <div
      className="font-selector"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="font-input-wrap">
        <input
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
          onFocus={() => {
            setOpen(true);
            setActive(-1);
          }}
          onClick={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false);
              return;
            }
            if (event.key === 'Enter' && open && matches[active]) {
              event.preventDefault();
              pick(matches[active].family);
              return;
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setOpen(true);
              const next =
                event.key === 'ArrowDown'
                  ? Math.min(active + 1, matches.length - 1)
                  : Math.max(0, active - 1);
              setActive(matches.length ? next : -1);
              document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' });
            }
          }}
          value={value}
          onChange={(e) => {
            setEditing(true);
            onChange(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          disabled={disabled}
          placeholder={t('font.search')}
          autoComplete="off"
          spellCheck={false}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          className="font-menu-toggle"
          aria-label={t('font.expand', { label })}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            const wasOpen = open;
            document.getElementById(id)?.focus();
            setOpen(!wasOpen);
            setActive(-1);
          }}
        >
          <ChevronDown size={14} />
        </button>
      </div>
      {open && (
        <div
          key={search}
          role="listbox"
          aria-label={t('font.candidates', { label })}
          id={`${id}-list`}
          className="font-menu"
        >
          {matches.map((f, i) => (
            <button
              type="button"
              tabIndex={-1}
              role="option"
              key={f.family}
              id={`${id}-${i}`}
              aria-selected={value === f.family}
              className={active === i ? 'active' : ''}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(f.family)}
            >
              {f.family}
            </button>
          ))}
          {!matches.length && <span>{fonts.length ? t('font.noMatch') : t('font.notReady')}</span>}
        </div>
      )}
      {selected ? (
        <details className="font-styles">
          <summary>
            {t('font.styles', { n: selected.styles.length })}
            {selected.axes.length > 0 && <span className="mini-tag">{t('font.variable')}</span>}
          </summary>
          <div className="style-chips">
            {selected.styles.map((s) => (
              <span key={s}>{s}</span>
            ))}
          </div>
        </details>
      ) : (
        <p className="font-help">
          {source && value
            ? t('font.missingValue')
            : source
              ? t('font.missingHint')
              : t('font.targetHint')}
        </p>
      )}
    </div>
  );
}
