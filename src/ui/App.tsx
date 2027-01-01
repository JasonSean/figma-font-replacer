import { StyleSelector } from './components/StyleSelector';
import {
  defaultLocale,
  isLocale,
  languageStorageKey,
  msg,
  type Locale,
  type Message,
} from '../i18n';
import { LanguageContext, LanguageSwitch, useText } from './language';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Check,
  CircleAlert,
  CircleHelp,
  Download,
  FileText,
  Info,
  LoaderCircle,
  ScanLine,
  ShieldCheck,
  TriangleAlert,
  X,
} from 'lucide-react';
import type {
  Context,
  FontFamily,
  FontInventory,
  PluginMessage,
  Progress,
  ReplacementReport,
  ScanOptions,
  ScanResult,
  UIMessage,
  WeightMapping as Mapping,
} from '../types';
import { ScopeSelector } from './components/ScopeSelector';
import { FontSelector } from './components/FontSelector';
import { WeightMapping } from './components/WeightMapping';
import { ResultList } from './components/ResultList';
import { demoMessage, demoView, isDemo, setDemoScenario, type DemoScenario } from './demo';
import { layerNeedsReview } from './summary';
import { reportCSV, reportJSON } from '../modules/report';
import brandIcon from './assets/brand-icon.png';

const initialOptions: ScanOptions = {
  scope: 'page',
  source: '',
  target: '',
  includeHidden: true,
  syncStyles: false,
};
function SectionTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="section-title">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      className={`toggle ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
export function App() {
  const [locale, setLocale] = useState<Locale>(() => {
    if (isDemo) {
      try {
        const saved = localStorage.getItem(languageStorageKey);
        if (isLocale(saved)) return saved;
      } catch {
        /* Opaque preview origins may not have local storage. */
      }
    }
    return defaultLocale;
  });
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <LanguageContext.Provider value={locale}>
      <AppView setLocale={setLocale} />
    </LanguageContext.Provider>
  );
}
function AppView({ setLocale }: { setLocale: (value: Locale) => void }) {
  const { locale, t, describe } = useText();
  const languageChosen = useRef(false);
  const hostReady = useRef(false);
  const pendingLanguage = useRef<Locale | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [bridgeId] = useState(() =>
    Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-'),
  );
  const [scenario, setScenario] = useState<DemoScenario>('normal');
  const [storedContext, setContext] = useState<Context | null>(null);
  const [fonts, setFonts] = useState<FontFamily[]>([]);
  const [inventory, setInventory] = useState<FontInventory | null>(null);
  const [startupProblem, setStartupProblem] = useState<Message | null>(null);
  const startupTimer = useRef<number | undefined>(undefined);
  const reconnectTimer = useRef<number | undefined>(undefined);
  const [options, setOptions] = useState(initialOptions);
  const [storedScan, setScan] = useState<ScanResult | null>(null);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [storedReport, setReport] = useState<ReplacementReport | null>(null);
  const { context, scan, report } = useMemo(
    () =>
      isDemo
        ? demoView(locale, storedContext, storedScan, storedReport)
        : { context: storedContext, scan: storedScan, report: storedReport },
    [locale, storedContext, storedScan, storedReport],
  );
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<Message | null>(null);
  const [notice, setNotice] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [autoMatch, setAutoMatch] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [acknowledge, setAcknowledge] = useState(false);
  const [help, setHelp] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const results = useRef<HTMLElement>(null);
  const receiveRef = useRef<(message: PluginMessage) => void>(() => {});
  receiveRef.current = (message) => {
    if (message.type === 'language' && !languageChosen.current && isLocale(message.locale))
      setLocale(message.locale);
    if (message.type === 'language-save-error' && message.locale === locale) setSaveError(true);
    if (message.type === 'context' || message.type === 'init') {
      window.clearTimeout(reconnectTimer.current);
      setContext(message.context);
      hostReady.current = true;
      if (pendingLanguage.current) {
        send({ type: 'set-language', locale: pendingLanguage.current });
        pendingLanguage.current = null;
      }
    }
    if (message.type === 'init') {
      window.clearTimeout(startupTimer.current);
      setStartupProblem(message.fonts.length ? null : msg('app.emptyCatalog'));
      setFonts(message.fonts);
      if (isDemo) setOptions({ ...initialOptions, source: 'PingFang SC', target: 'Noto Sans SC' });
    }
    if (message.type === 'font-list-error') {
      window.clearTimeout(reconnectTimer.current);
      window.clearTimeout(startupTimer.current);
      setStartupProblem(message.message);
    }
    if (message.type === 'inventory-result') {
      setInventory(message.result);
      setBusy(false);
      setProgress(null);
      setCancelling(false);
    }
    if (message.type === 'progress') {
      setProgress(message.progress);
      setBusy(true);
    }
    if (message.type === 'scan-result') {
      setInventory(null);
      setScan(message.result);
      setMappings(message.result.mappings);
      setAutoMatch(true);
      setBusy(false);
      setProgress(null);
      setCancelling(false);
      setTimeout(() => results.current?.parentElement?.scrollTo({ top: 0, behavior: 'auto' }), 80);
    }
    if (message.type === 'report') {
      setReport(message.report);
      setBusy(false);
      setProgress(null);
      setCancelling(false);
      setTimeout(() => results.current?.parentElement?.scrollTo({ top: 0, behavior: 'auto' }), 80);
    }
    if (message.type === 'error') {
      setError(message.message);
      setBusy(false);
      setProgress(null);
      setCancelling(false);
    }
    if (message.type === 'invalidated') {
      setInventory(null);
      setScan(null);
      setMappings([]);
      setNotice(message.reason);
      setConfirm(false);
    }
    if (message.type === 'cancelled') {
      setBusy(false);
      setCancelling(false);
      setProgress(null);
      setScan(null);
      setNotice(msg('app.cancelled'));
    }
  };
  const send = (message: UIMessage) => {
    if (isDemo) demoMessage(message, (m) => receiveRef.current(m));
    else parent.postMessage({ pluginMessage: { ...message, bridgeId } }, '*');
  };
  const selectLanguage = (next: Locale) => {
    languageChosen.current = true;
    setLocale(next);
    setSaveError(false);
    if (isDemo) {
      try {
        localStorage.setItem(languageStorageKey, next);
      } catch {
        setSaveError(true);
      }
    } else if (hostReady.current) send({ type: 'set-language', locale: next });
    else pendingLanguage.current = next;
  };
  const connect = () => {
    setStartupProblem(null);
    window.clearTimeout(startupTimer.current);
    window.clearTimeout(reconnectTimer.current);
    // One retry for an init request lost while the host is attaching its handler.
    reconnectTimer.current = window.setTimeout(() => {
      reconnectTimer.current = window.setTimeout(() => setStartupProblem(msg('app.noReply')), 4000);
      send({ type: 'init' });
    }, 1000);
    startupTimer.current = window.setTimeout(() => {
      setStartupProblem(msg('app.timeout'));
    }, 22000);
    send({ type: 'init' });
  };
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      // Figma guarantees the pluginMessage envelope, not the relaying WindowProxy.
      const message = event.data?.pluginMessage;
      if (isDemo || message?.bridgeId !== bridgeId || typeof message.type !== 'string') return;
      receiveRef.current(event.data.pluginMessage);
    };
    window.addEventListener('message', listener);
    connect();
    return () => {
      window.removeEventListener('message', listener);
      window.clearTimeout(startupTimer.current);
      window.clearTimeout(reconnectTimer.current);
    };
  }, []);
  useEffect(() => {
    if (confirm) dialog.current?.showModal();
    else dialog.current?.close();
  }, [confirm]);
  const change = (patch: Partial<ScanOptions>) => {
    if (patch.scope !== undefined || patch.includeHidden !== undefined) setInventory(null);
    setOptions((current) => ({ ...current, ...patch }));
    setScan(null);
    setMappings([]);
    setReport(null);
    setError(null);
    setNotice(null);
  };
  const availableNames = new Set(fonts.map((f) => f.family));
  const sourceFonts = [
    ...fonts,
    ...(inventory?.families ?? [])
      .filter((f) => !availableNames.has(f.family))
      .map((f) => ({ family: f.family, styles: [], axes: [] })),
  ];
  const target = fonts.find((f) => f.family === options.target);
  const hasScope = Boolean(context && (options.scope !== 'selection' || context.selectionCount));
  const discoverFirst =
    !inventory && (!fonts.length || !options.source.trim() || !options.target.trim());
  const canPreview = Boolean(
    hasScope && options.source.trim() && target && options.source !== options.target,
  );
  const canScan = discoverFirst ? hasScope : canPreview;
  const unresolved = mappings.filter((m) => !m.target).length;
  const readable = scan?.layers.filter((l) => !l.error).length ?? 0;
  const ready = scan?.layers.filter((layer) => !layerNeedsReview(layer, mappings)).length ?? 0;
  const needsAck = Boolean(
    scan?.warnings.length || mappings.some((m) => ['approximate', 'manual'].includes(m.kind)),
  );
  const canReplace = Boolean(
    scan && !report && (readable > 0 || scan.styles.length > 0) && unresolved === 0,
  );
  const startScan = (discover: boolean) => {
    if (discover) setInventory(null);
    setBusy(true);
    setReport(null);
    setScan(null);
    setError(null);
    setNotice(null);
    setCancelling(false);
    if (discover)
      send({
        type: 'inventory',
        options: { scope: options.scope, includeHidden: options.includeHidden },
      });
    else send({ type: 'scan', options });
  };
  const download = (format: 'csv' | 'json') => {
    if (!report) return;
    const content =
      format === 'csv' ? reportCSV(report, locale) : reportJSON(report, scan, mappings, locale);
    const url = URL.createObjectURL(
      new Blob([content], {
        type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `font-replacer-${report.finishedAt.slice(0, 10)}.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const invalidTarget = Boolean(fonts.length && options.target && !target);
  const sameFamily = Boolean(options.source && options.source === options.target);
  return (
    <div className={isDemo ? 'preview-shell' : 'plugin-shell'}>
      {isDemo && (
        <div className="preview-toolbar">
          <span>
            {t('preview.title')} <small>{t('preview.note')}</small>
          </span>
          <select
            aria-label={t('preview.scenario')}
            disabled={busy}
            value={scenario}
            onChange={(event) => {
              const next = event.target.value as DemoScenario;
              setScenario(next);
              setDemoScenario(next);
              change({});
            }}
          >
            <option value="normal">{t('preview.normal')}</option>
            <option value="weights">{t('preview.weights')}</option>
            <option value="empty">{t('preview.empty')}</option>
            <option value="failure">{t('preview.failure')}</option>
          </select>
        </div>
      )}
      <div className="app">
        <header className="app-header">
          <img className="brand-mark" src={brandIcon} alt="" />
          <div className="brand-copy">
            <h1>{t('app.name')}</h1>
            <p>{t('app.subtitle')}</p>
          </div>
          <LanguageSwitch onSelect={selectLanguage} />
          <button
            className="icon-button"
            title={t('app.help')}
            aria-label={t('app.help')}
            aria-expanded={help}
            onClick={() => setHelp(!help)}
          >
            <CircleHelp size={16} />
          </button>
        </header>
        <div className="document-bar">
          <FileText size={13} />
          <span title={context?.fileName}>
            {context?.fileName ?? (startupProblem ? t('app.offline') : t('app.connecting'))}
          </span>
          <span className="document-divider">/</span>
          <strong>{context?.pageName ?? '—'}</strong>
        </div>
        <main>
          {saveError && (
            <p className="message info" role="status">
              {t('app.saveLanguageFailed')}
            </p>
          )}
          {help && (
            <div className="help-panel">
              <strong>{t('app.helpSteps')}</strong>
              <p>{t('app.helpFonts')}</p>
              <p>{t('app.helpLayout')}</p>
            </div>
          )}
          {startupProblem && (
            <div className="message error" role="alert">
              <TriangleAlert size={15} />
              <span>{describe(startupProblem)}</span>
              <button onClick={connect}>
                {context ? t('app.retryFonts') : t('app.reconnect')}
              </button>
            </div>
          )}
          {error && (
            <div className="message error" role="alert">
              <TriangleAlert size={15} />
              <span>{describe(error)}</span>
              <button aria-label={t('app.closeError')} onClick={() => setError(null)}>
                <X size={14} />
              </button>
            </div>
          )}
          {notice && (
            <div className="message info" role="status">
              <Info size={15} />
              <span>{describe(notice)}</span>
            </div>
          )}
          <details className={`configuration ${scan ? 'has-scan' : ''}`} open={!scan}>
            <summary>
              <div>
                <strong>
                  {options.source} <ArrowRight size={12} /> {options.target}
                </strong>
                <span>
                  {t(`scope.${options.scope}`)} ·{' '}
                  {options.includeHidden ? t('options.hidden') : t('options.visible')}
                </span>
              </div>
              <span>{t('scope.edit')}</span>
            </summary>
            <section className="scope-section">
              <SectionTitle title={t('scope.title')} />
              <ScopeSelector
                value={options.scope}
                onChange={(scope) => change({ scope })}
                disabled={busy}
              />
              <p className="scope-help">
                {options.scope === 'page'
                  ? t('scope.pageHint', { page: context?.pageName ?? t('scope.page') })
                  : options.scope === 'file'
                    ? t('scope.fileHint')
                    : context?.selectionCount
                      ? t('scope.selectionHint', { n: context.selectionCount })
                      : t('scope.pick')}
                {options.scope !== 'selection' && !!context?.selectionCount && (
                  <button
                    className="scope-link"
                    disabled={busy}
                    onClick={() => change({ scope: 'selection' })}
                  >
                    {t('scope.shortcut', { n: context.selectionCount })}
                  </button>
                )}
              </p>
            </section>
            <section className="fonts-section">
              <SectionTitle title={t('font.title')}>
                <span className="section-note">{t('font.exactFamily')}</span>
              </SectionTitle>
              {inventory && (
                <div className="inventory-panel" aria-live="polite">
                  <div className="inventory-heading">
                    <strong>{t('inventory.found', { n: inventory.families.length })}</strong>
                    <button
                      className="scope-link"
                      disabled={busy || !hasScope}
                      onClick={() => startScan(true)}
                    >
                      {t('inventory.refresh')}
                    </button>
                  </div>
                  {inventory.families.length > 0 ? (
                    <StyleSelector
                      label={t('inventory.choose')}
                      disabled={busy}
                      value={inventory.families.some(f => f.family === options.source) ? options.source : ''}
                      onChange={source => change({ source })}
                      options={[
                        { value: '', label: t('inventory.placeholder') },
                        ...inventory.families.map(f => ({
                          value: f.family,
                          label: t('inventory.family', { family: f.family, n: f.layers }),
                        })),
                      ]}
                    />
                  ) : (
                    <p>{t('inventory.empty')}</p>
                  )}
                  {inventory.unreadable > 0 && (
                    <p>{t('inventory.unreadable', { n: inventory.unreadable })}</p>
                  )}
                  {inventory.warnings.map((w, i) => (
                    <p key={i}>{describe(w)}</p>
                  ))}
                </div>
              )}
              <div className="font-pair">
                <FontSelector
                  label={t('font.source')}
                  value={options.source}
                  onChange={(source) => change({ source })}
                  fonts={sourceFonts}
                  disabled={busy}
                  source
                />
                <div className="font-arrow">
                  <ArrowDown size={14} />
                </div>
                <FontSelector
                  label={t('font.target')}
                  value={options.target}
                  onChange={(target) => change({ target })}
                  fonts={fonts}
                  disabled={busy}
                />
              </div>
              {invalidTarget && (
                <p className="field-error" role="alert">
                  {t('font.invalid')}
                </p>
              )}
              {sameFamily && (
                <p className="field-error" role="alert">
                  {t('font.same')}
                </p>
              )}
            </section>
            <details className="advanced">
              <summary>
                <span>{t('options.title')}</span>
                <span className="advanced-summary">
                  {options.includeHidden ? t('options.hiddenShort') : t('options.visible')}
                  {options.syncStyles ? ` · ${t('options.syncShort')}` : ''}
                </span>
              </summary>
              <div className="option-row">
                <div>
                  <strong>{t('options.hidden')}</strong>
                  <p>{t('options.hiddenHint')}</p>
                </div>
                <Toggle
                  label={t('options.hidden')}
                  checked={options.includeHidden}
                  onChange={(includeHidden) => change({ includeHidden })}
                  disabled={busy}
                />
              </div>
              <div className="option-row">
                <div>
                  <strong>{t('options.sync')}</strong>
                  <p>{t('options.syncHint')}</p>
                </div>
                <Toggle
                  label={t('options.syncToggle')}
                  checked={options.syncStyles}
                  onChange={(syncStyles) => change({ syncStyles })}
                  disabled={busy}
                />
              </div>
              {options.syncStyles && (
                <div className="inline-warning">
                  <Info size={14} />
                  <span>{t('options.syncWarn')}</span>
                </div>
              )}
            </details>
          </details>
          {!scan && (
            <div className="setup-note">
              <CircleAlert size={12} strokeWidth={1.5} />
              <div>
                <p aria-live="polite">
                  {!context
                    ? t('setup.connect')
                    : !hasScope
                      ? t('setup.pick')
                      : discoverFirst
                        ? t('setup.discover')
                        : !fonts.length
                          ? t('setup.wait')
                          : !options.source.trim() || !options.target.trim()
                            ? t('setup.choose')
                            : t('setup.ready')}
                </p>
              </div>
            </div>
          )}
          {scan && !report && (
            <section ref={results} className="review-heading">
              <div className="review-title">
                <div>
                  <p className="eyebrow">{t('scan.complete')}</p>
                  <div className="heading-line">
                    <h2>
                      {scan.layers.length || scan.styles.length
                        ? t('scan.preview')
                        : t('scan.empty')}
                    </h2>
                    <p className="heading-meta scan-meta">
                      {t('scan.coverage', { layers: scan.scanned, pages: scan.pages })}
                    </p>
                  </div>
                </div>
                <Check size={22} />
              </div>
              {scan.layers.length > 0 && (
                <div className="stats">
                  <div>
                    <strong>{scan.layers.filter((l) => !l.error).length}</strong>
                    <span>{t('scan.matched')}</span>
                  </div>
                  <div>
                    <strong>{ready}</strong>
                    <span>{t('scan.exact')}</span>
                  </div>
                  <div>
                    <strong>{scan.layers.length - ready}</strong>
                    <span>{t('scan.review')}</span>
                  </div>
                </div>
              )}
              {scan.layers.length === 0 && scan.styles.length === 0 && (
                <p className="empty-small">{t('scan.emptyHint')}</p>
              )}
              {scan.styles.length > 0 && (
                <p className="scope-help">{t('scan.styles', { n: scan.styles.length })}</p>
              )}
              {scan.warnings.map((warning, i) => (
                <div className="inline-warning" key={i}>
                  <TriangleAlert size={14} />
                  <span>{describe(warning)}</span>
                </div>
              ))}
            </section>
          )}
          {scan && !report && mappings.length > 0 && (
            <section className="weight-section">
              <SectionTitle title={t('weight.title')}>
                <span className="section-note">{t('weight.auto')}</span>
                <Toggle
                  label={t('weight.autoToggle')}
                  checked={autoMatch}
                  disabled={busy}
                  onChange={(value) => {
                    setAutoMatch(value);
                    setMappings(
                      value
                        ? scan.mappings
                        : mappings.map((m) => ({
                            ...m,
                            target: null,
                            kind: 'unresolved',
                            reason: msg('engine.choose'),
                          })),
                    );
                  }}
                />
              </SectionTitle>
              <WeightMapping
                mappings={mappings}
                target={target}
                disabled={busy}
                onChange={(value) => {
                  setMappings(value);
                  setAcknowledge(false);
                }}
              />
              {unresolved > 0 && (
                <p className="warning-copy">{t('weight.missing', { n: unresolved })}</p>
              )}
            </section>
          )}
          {report && (
            <section ref={results} className="results-section">
              <div className="report-heading">
                <span className="report-check">
                  <Check size={22} />
                </span>
                <div>
                  <p className="eyebrow">{t('report.title')}</p>
                  <div className="heading-line">
                    <h2>
                      {report.cancelled + report.styleCancelled
                        ? t('report.stopped')
                        : report.failed +
                            report.partial +
                            report.skipped +
                            report.styleFailed +
                            report.styleSkipped
                          ? t('report.review')
                          : t('report.complete')}
                    </h2>
                    <p className="heading-meta report-meta">
                      {t('report.summary', {
                        n: report.replacedRanges,
                        seconds: (report.durationMs / 1000).toFixed(1),
                      })}
                    </p>
                  </div>
                </div>
              </div>
              <div className="stats">
                <div>
                  <strong>{report.success}</strong>
                  <span>{t('report.success')}</span>
                </div>
                <div>
                  <strong>{report.failed + report.partial}</strong>
                  <span>{t('report.failed')}</span>
                </div>
                <div>
                  <strong>{report.skipped + report.cancelled}</strong>
                  <span>{t('report.skipped')}</span>
                </div>
              </div>
              {scan?.styles.length ? (
                <p className="scope-help">
                  {t('report.styles', {
                    ok: report.styleSuccess,
                    failed: report.styleFailed,
                    skipped: report.styleSkipped + report.styleCancelled,
                  })}
                </p>
              ) : null}
              {report.layoutChanged > 0 && (
                <div className="inline-warning">
                  <TriangleAlert size={14} />
                  {t('report.layout', { n: report.layoutChanged })}
                </div>
              )}
              <div className="report-exports">
                <button onClick={() => download('csv')}>
                  <Download size={14} />
                  {t('report.csv')}
                </button>
                <button onClick={() => download('json')}>
                  <Download size={14} />
                  {t('report.json')}
                </button>
              </div>
            </section>
          )}
          {scan && (scan.layers.length > 0 || report) && (
            <section className="layer-section">
              <SectionTitle title={report ? t('report.details') : t('scan.matched')}>
                <span className="section-note">{t('report.expand')}</span>
              </SectionTitle>
              <ResultList
                key={`${scan.id}-${report ? 'report' : 'preview'}`}
                layers={scan.layers}
                items={report?.items}
                mappings={mappings}
                disabled={busy}
                onFocus={(id) => {
                  if (isDemo) setNotice(msg('preview.noFocus'));
                  else send({ type: 'focus', id });
                }}
              />
            </section>
          )}
        </main>
        <footer className="app-footer">
          {busy ? (
            <div className="progress-block" role="status" aria-live="polite">
              <div>
                <LoaderCircle className="spin" size={15} />
                <span>{progress ? describe(progress.label) : t('action.prepare')}</span>
                <button
                  disabled={cancelling}
                  onClick={() => {
                    setCancelling(true);
                    send({ type: 'cancel' });
                  }}
                >
                  {cancelling ? t('action.cancelling') : t('action.cancel')}
                </button>
              </div>
              <progress max={progress?.total || 1} value={progress?.done ?? 0} />
              <p>{t('action.cancelHint')}</p>
            </div>
          ) : (
            <>
              <div className={`footer-buttons ${scan && !report ? '' : 'single-action'}`}>
                {scan && !report ? (
                  <>
                    <button
                      className="secondary-button"
                      disabled={!canScan}
                      onClick={() => startScan(discoverFirst)}
                    >
                      {t('action.rescan')}
                    </button>
                    <button
                      className="primary-button"
                      aria-label={t('action.confirm')}
                      disabled={!canReplace}
                      onClick={() => {
                        setAcknowledge(false);
                        setConfirm(true);
                      }}
                    >
                      {t('action.confirm')}
                      <ArrowRight size={15} />
                    </button>
                  </>
                ) : (
                  <button
                    className="primary-button"
                    disabled={!canScan}
                    onClick={() => startScan(discoverFirst)}
                  >
                    <ScanLine size={16} />
                    {report
                      ? t('action.again')
                      : inventory
                        ? t('action.preview')
                        : t('action.scan')}
                    <ArrowRight size={15} />
                  </button>
                )}
              </div>
            </>
          )}
          <div className="footer-meta">
            <span className="version">V1.2.7</span>
            <p className="footer-assurance">
              <ShieldCheck size={12} aria-hidden="true" />
              <span>{t(!busy && scan && !report ? 'footer.confirm' : 'footer.undo')}</span>
            </p>
          </div>
        </footer>
        <dialog
          ref={dialog}
          className="confirm-dialog"
          onCancel={() => setConfirm(false)}
          onClick={(e) => {
            if (e.target === dialog.current) setConfirm(false);
          }}
          aria-labelledby="confirm-title"
        >
          <div className="dialog-content">
            <div className="dialog-heading">
              <h2 id="confirm-title">{t('confirm.title')}</h2>
              <LanguageSwitch onSelect={selectLanguage} />
            </div>
            <p className="dialog-subtitle">
              {t('confirm.layers', { scope: t(`scope.${options.scope}`), n: readable })}
              {scan?.styles.length ? t('confirm.styles', { n: scan.styles.length }) : ''}
            </p>
            <div className="confirm-fonts">
              <span>{options.source}</span>
              <ArrowDown size={17} />
              <strong>{options.target}</strong>
            </div>
            <p>{t('confirm.hint')}</p>
            {scan?.warnings.map((w, i) => (
              <p className="warning-copy" key={i}>
                {describe(w)}
              </p>
            ))}
            {needsAck && (
              <label className="acknowledge">
                <input
                  type="checkbox"
                  checked={acknowledge}
                  onChange={(e) => setAcknowledge(e.target.checked)}
                />
                {t('confirm.ack')}
              </label>
            )}
            <div className="dialog-actions">
              <button className="secondary-button" onClick={() => setConfirm(false)}>
                {t('confirm.back')}
              </button>
              <button
                className="primary-button"
                disabled={needsAck && !acknowledge}
                onClick={() => {
                  setConfirm(false);
                  setBusy(true);
                  setError(null);
                  setCancelling(false);
                  send({ type: 'replace', scanId: scan!.id, mappings, acknowledge });
                }}
              >
                {t('confirm.start')}
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </dialog>
      </div>
    </div>
  );
}
