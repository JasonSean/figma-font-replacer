import { useText } from '../language';
import { Files, Layers, MousePointer2 } from 'lucide-react';
import type { Scope } from '../../types';
export function ScopeSelector({
  value,
  onChange,
  disabled,
}: {
  value: Scope;
  onChange: (value: Scope) => void;
  disabled: boolean;
}) {
  const { t } = useText();
  const scopes = [
    { value: 'page', label: t('scope.page'), icon: Layers },
    { value: 'file', label: t('scope.file'), icon: Files },
    { value: 'selection', label: t('scope.selection'), icon: MousePointer2 },
  ] as const;
  return (
    <div className="scope-selector" role="group" aria-label={t('scope.title')}>
      {scopes.map(({ value: scope, label, icon: Icon }) => (
        <button
          key={scope}
          type="button"
          disabled={disabled}
          aria-pressed={value === scope}
          className={value === scope ? 'selected' : ''}
          onClick={() => onChange(scope)}
        >
          <Icon size={15} />
          {label}
        </button>
      ))}
    </div>
  );
}
