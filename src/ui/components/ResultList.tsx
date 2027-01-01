import { useText } from '../language';
import { useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, Search } from 'lucide-react';
import type { LayerRecord, ReportItem, WeightMapping } from '../../types';
import { layerNeedsReview } from '../summary';
export function ResultList({
  layers,
  items,
  mappings,
  onFocus,
  disabled,
}: {
  layers: LayerRecord[];
  items?: ReportItem[];
  mappings: WeightMapping[];
  onFocus: (id: string) => void;
  disabled: boolean;
}) {
  const { t, describe } = useText();
  const [search, setSearch] = useState('');
  const [issues, setIssues] = useState(false);
  const [limit, setLimit] = useState(30);
  const layerMap = useMemo(() => new Map(layers.map((layer) => [layer.id, layer])), [layers]);
  const rows = items
    ? items.map((item) => ({ item, layer: layerMap.get(item.id) }))
    : layers.map((layer) => ({ layer, item: undefined }));
  const filtered = rows.filter(({ layer, item }) => {
    const hasIssue = item
      ? item.status !== 'success' || item.layoutChanged || item.messages.length > 0
      : layer && layerNeedsReview(layer, mappings);
    return (
      (!issues || hasIssue) &&
      `${item?.name ?? layer?.name} ${item?.type === 'style' ? t('engine.stylePage') : (item?.pageName ?? layer?.pageName)}`
        .toLowerCase()
        .includes(search.toLowerCase())
    );
  });
  return (
    <div className="result-list">
      <div className="list-toolbar">
        <div className="list-search">
          <Search size={13} />
          <input
            aria-label={t('list.searchLabel')}
            placeholder={t('list.search')}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(30);
            }}
          />
        </div>
        <label className="issue-filter">
          <input
            type="checkbox"
            checked={issues}
            onChange={(e) => {
              setIssues(e.target.checked);
              setLimit(30);
            }}
          />
          {t('list.issues')}
        </label>
      </div>
      <div className="layer-list">
        {filtered.slice(0, limit).map(({ layer, item }) => (
          <details key={item?.id ?? layer!.id} className="layer-row">
            <summary>
              <span className="text-icon">T</span>
              <div className="layer-title">
                <strong>{item?.name ?? layer!.name}</strong>
                <span>
                  {item?.type === 'style'
                    ? t('engine.stylePage')
                    : (item?.pageName ?? layer!.pageName)}
                  {layer && ` / ${layer.frameName}`}
                </span>
              </div>
              <span
                className={`row-status ${item?.status ?? (layer?.error ? 'failed' : layer?.missingFont ? 'partial' : '')}`}
              >
                {item
                  ? t(`status.${item.status}`)
                  : layer?.error
                    ? t('list.readFailed')
                    : layer?.missingFont
                      ? t('list.missingFont')
                      : t('list.ranges', { n: layer!.ranges.length })}
              </span>
              <ChevronDown size={12} />
            </summary>
            <div className="layer-detail">
              {layer?.ranges.map((r, index) => (
                <div className="range-row" key={index}>
                  <span className="range-text" title={r.characters}>
                    {r.characters || t('list.emptyLayer')}
                  </span>
                  <small>
                    {r.start}–{r.end} · {r.fontSize}px
                  </small>
                  <span>
                    {r.font.style} →{' '}
                    {mappings.find((m) => m.key === r.mappingKey)?.target?.style ??
                      t('weight.unresolved')}
                  </span>
                </div>
              ))}
              {layer?.error && <p>{describe(layer.error)}</p>}
              {item?.messages.map((m, i) => (
                <p className="detail-message" key={i}>
                  {describe(m)}
                </p>
              ))}
              {(!item || item.type === 'layer') && (
                <button
                  type="button"
                  className="text-button"
                  disabled={disabled}
                  onClick={() => onFocus(item?.id ?? layer!.id)}
                >
                  {t('list.focus')}
                  <ArrowUpRight size={12} />
                </button>
              )}
            </div>
          </details>
        ))}
      </div>
      {filtered.length === 0 && <p className="empty-small">{t('list.empty')}</p>}
      {filtered.length > limit && (
        <button className="load-more" onClick={() => setLimit(limit + 30)}>
          {t('list.more', { n: filtered.length - limit })}
        </button>
      )}
    </div>
  );
}
