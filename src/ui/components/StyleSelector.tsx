import { useText } from '../language';
import { useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export function StyleSelector({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useText();
  const id = useId();
  const control = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
    control.current?.focus();
  };
  return (
    <div
      className="style-selector"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={control}
        type="button"
        role="combobox"
        className="style-control"
        aria-label={label}
        aria-expanded={open && !disabled}
        aria-controls={id}
        aria-activedescendant={open && !disabled ? `${id}-${active}` : undefined}
        disabled={disabled}
        onClick={() => {
          setActive(
            Math.max(
              0,
              options.findIndex((option) => option.value === value),
            ),
          );
          setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false);
            return;
          }
          if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            setOpen(true);
            const index =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? options.length - 1
                  : Math.max(
                      0,
                      Math.min(options.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)),
                    );
            setActive(index);
            requestAnimationFrame(() =>
              document.getElementById(`${id}-${index}`)?.scrollIntoView({ block: 'nearest' }),
            );
          }
          if ((event.key === 'Enter' || event.key === ' ') && open) {
            event.preventDefault();
            pick(options[active].value);
          }
        }}
      >
        <span>{options.find((option) => option.value === value)?.label ?? t('weight.choose')}</span>
        <ChevronDown size={14} />
      </button>
      {open && !disabled && (
        <div
          id={id}
          role="listbox"
          aria-label={t('font.candidates', { label })}
          className="font-menu"
        >
          {options.map((option, index) => (
            <button
              type="button"
              role="option"
              tabIndex={-1}
              key={option.value}
              id={`${id}-${index}`}
              aria-selected={option.value === value}
              className={active === index ? 'active' : ''}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
