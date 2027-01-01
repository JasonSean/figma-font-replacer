import { msg } from '../../i18n';
import { useText } from '../language';
import { ArrowRight, Check, SlidersHorizontal } from 'lucide-react';
import type { FontFamily, WeightMapping as Mapping } from '../../types';
import { StyleSelector } from './StyleSelector';
export function WeightMapping({
  mappings,
  target,
  onChange,
  disabled,
}: {
  mappings: Mapping[];
  target?: FontFamily;
  onChange: (mappings: Mapping[]) => void;
  disabled: boolean;
}) {
  const { t, describe } = useText();
  return (
    <div className="mapping-table">
      {mappings.map((m, index) => (
        <div className="mapping-row" key={m.key}>
          <div className="mapping-source">
            <strong>{m.source.style}</strong>
            <span>
              {m.source.variationSettings?.wght
                ? `wght ${m.source.variationSettings.wght}`
                : m.weight
                  ? t('weight.value', { weight: m.weight })
                  : t('weight.unknown')}
            </span>
          </div>
          <ArrowRight size={13} className="muted" />
          <div className="mapping-target">
            <StyleSelector
              label={t('weight.target', { style: m.source.style })}
              disabled={disabled}
              value={m.kind === 'variable' ? '__variable' : (m.target?.style ?? '')}
              onChange={(value) => {
                if (value === '__variable') return;
                onChange(
                  mappings.map((item, i) =>
                    i !== index
                      ? item
                      : {
                          ...item,
                          target: value ? { family: target!.family, style: value } : null,
                          kind: value ? 'manual' : 'unresolved',
                          reason: msg('engine.manual'),
                        },
                  ),
                );
              }}
              options={[
                { value: '', label: t('weight.choose') },
                ...(m.kind === 'variable'
                  ? [
                      {
                        value: '__variable',
                        label: `${m.target?.style} · wght ${m.target?.variationSettings?.wght}`,
                      },
                    ]
                  : []),
                ...(target?.styles ?? []).map((style) => ({ value: style, label: style })),
              ]}
            />

            <span className={`match-status ${m.kind}`} title={describe(m.reason)}>
              {m.kind === 'exact' || m.kind === 'variable' ? (
                <Check size={10} />
              ) : (
                <SlidersHorizontal size={10} />
              )}
              {t(`weight.${m.kind}`)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
