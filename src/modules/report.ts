import { defaultLocale, format, translate, type Locale, type Message } from '../i18n';
import type { WeightMapping } from '../types';
import type { ReplacementReport, ReportItem, ScanResult } from '../types';
export function makeReport(
  scan: ScanResult,
  items: ReportItem[],
  started: number,
): ReplacementReport {
  const layers = items.filter((i) => i.type === 'layer');
  return {
    scanId: scan.id,
    source: scan.options.source,
    target: scan.options.target,
    scope: scan.options.scope,
    items,
    success: layers.filter((i) => i.status === 'success').length,
    partial: layers.filter((i) => i.status === 'partial').length,
    failed: layers.filter((i) => i.status === 'failed').length,
    skipped: layers.filter((i) => i.status === 'skipped').length,
    cancelled: layers.filter((i) => i.status === 'cancelled').length,
    styleSuccess: items.filter((i) => i.type === 'style' && i.status === 'success').length,
    styleFailed: items.filter((i) => i.type === 'style' && i.status === 'failed').length,
    styleSkipped: items.filter((i) => i.type === 'style' && i.status === 'skipped').length,
    styleCancelled: items.filter((i) => i.type === 'style' && i.status === 'cancelled').length,
    replacedRanges: items.reduce((sum, i) => sum + (i.type === 'layer' ? i.replacedRanges : 0), 0),
    layoutChanged: layers.filter((i) => i.layoutChanged).length,
    durationMs: Date.now() - started,
    finishedAt: new Date().toISOString(),
  };
}
export function reportCSV(report: ReplacementReport, locale: Locale = defaultLocale) {
  // Prevent spreadsheet formula execution in designer-controlled names.
  const escape = (value: unknown) => {
    let s = String(value ?? '');
    if (/^[\s]*[=+@\-\t\r\n]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows: unknown[][] = [
    (
      [
        'csv.type',
        'csv.page',
        'csv.name',
        'csv.status',
        'csv.replaced',
        'csv.total',
        'csv.size',
        'csv.notes',
      ] as const
    ).map((k) => translate(locale, k)),
    ...report.items.map((i) => [
      translate(locale, `csv.${i.type}`),
      i.type === 'style' ? translate(locale, 'engine.stylePage') : i.pageName,
      i.name,
      translate(locale, `status.${i.status}`),
      i.replacedRanges,
      i.totalRanges,
      translate(locale, i.layoutChanged ? 'csv.yes' : 'csv.no'),
      i.messages.map((m) => format(locale, m)).join(translate(locale, 'csv.separator')),
    ]),
  ];
  return '\uFEFF' + rows.map((row) => row.map(escape).join(',')).join('\r\n');
}

// Preserve JSON field names, IDs, status codes and document data for integrations;
// localize only explanatory fields.
export function reportJSON(
  report: ReplacementReport,
  scan: ScanResult | null,
  mappings: WeightMapping[],
  locale: Locale,
) {
  const render = (m: Message) => format(locale, m);
  const mapping = (m: WeightMapping) => ({ ...m, reason: render(m.reason) });
  return JSON.stringify(
    {
      ...report,
      locale,
      items: report.items.map((item) => ({
        ...item,
        pageName: item.type === 'style' ? translate(locale, 'engine.stylePage') : item.pageName,
        messages: item.messages.map(render),
      })),
      preview: scan && {
        ...scan,
        warnings: scan.warnings.map(render),
        mappings: scan.mappings.map(mapping),
        layers: scan.layers.map((layer) => ({
          ...layer,
          error: layer.error && render(layer.error),
        })),
      },
      mappings: mappings.map(mapping),
    },
    null,
    2,
  );
}
