import { msg, translate, type Key, type Locale } from '../i18n';
import type { Context, ReplacementReport } from '../types';
import type { FontFamily, PluginMessage, ScanOptions, ScanResult, UIMessage } from '../types';
import { matchFont } from '../modules/fontMatcher';
import { mappingKey } from '../modules/utils';
import { makeReport } from '../modules/report';
export const isDemo =
  window.parent === window || document.documentElement.hasAttribute('data-font-replacer-preview');
export type DemoScenario = 'normal' | 'weights' | 'empty' | 'failure';
let scenario: DemoScenario = 'normal';
export function setDemoScenario(value: DemoScenario) {
  scenario = value;
  latest = null;
  generation++;
}
const fonts: FontFamily[] = [
  { family: 'MiSans', styles: ['Regular', 'Medium', 'Bold'], axes: [] },
  { family: 'PingFang SC', styles: ['Regular', 'Medium', 'Semibold', 'Light'], axes: [] },
  { family: 'Noto Sans SC', styles: ['Light', 'Regular', 'Medium', 'SemiBold', 'Bold'], axes: [] },
  { family: 'Inter', styles: ['Regular', 'Medium', 'Semi Bold', 'Bold'], axes: ['wght'] },
  { family: 'Arial', styles: ['Regular', 'Bold', 'Italic'], axes: [] },
];
let latest: ScanResult | null = null;
const context = {
  fileName: 'demo.file',
  pageName: 'demo.page',
  pageId: 'demo-page',
  selectionCount: 2,
};
function sampleScan(options: ScanOptions): ScanResult {
  const sourceStyles = ['Regular', 'Medium', scenario === 'weights' ? 'Heavy' : 'Semibold'];
  const weights = [400, 500, scenario === 'weights' ? 900 : 600];
  const mappings = sourceStyles.map((style, i) =>
    matchFont(
      { family: options.source, style },
      weights[i],
      fonts.find((f) => f.family === options.target)!,
    ),
  );
  const names = [
    'demo.balance',
    'demo.spending',
    'demo.transfer',
    'demo.bills',
    'demo.hello',
    'demo.assets',
    'demo.security',
    'demo.pay',
  ];
  const layers = (scenario === 'empty' ? [] : names).map((name, i) => ({
    id: `demo-${i}`,
    name,
    pageId: context.pageId,
    pageName: 'demo.page',
    frameName: i < 4 ? 'demo.account' : 'demo.overview',
    kind: 'TEXT' as const,
    fingerprint: '',
    width: 120,
    height: 24,
    missingFont: false,
    component: false,
    instance: false,
    ranges: [
      {
        start: 0,
        end: name.length,
        characters: name,
        font: { family: options.source, style: sourceStyles[i % 3] },
        weight: weights[i % 3],
        fontSize: i < 2 ? 24 : 16,
        mappingKey: mappingKey(
          { family: options.source, style: sourceStyles[i % 3] },
          weights[i % 3],
        ),
      },
    ],
  }));
  return {
    id: `demo-${Date.now()}`,
    options,
    pageId: context.pageId,
    selectionIds: [],
    scanned: 146,
    pages: options.scope === 'file' ? 10 : 1,
    styles:
      options.syncStyles && scenario !== 'empty'
        ? [
            {
              id: 'demo-style',
              name: 'demo.body',
              font: { family: options.source, style: 'Regular' },
              mappingKey: mappings[0].key,
              fingerprint: '',
            },
          ]
        : [],
    mappings: scenario === 'empty' ? [] : mappings,
    warnings: options.syncStyles && scenario !== 'empty' ? [msg('engine.styles', { n: 1 })] : [],
    createdAt: new Date().toISOString(),
    layers,
  };
}
let generation = 0;
export function demoMessage(message: UIMessage, receive: (message: PluginMessage) => void) {
  if (message.type === 'init') {
    receive({ type: 'init', context, fonts });
    return;
  }
  if (message.type === 'cancel') {
    generation++;
    receive({ type: 'cancelled' });
    return;
  }
  if (message.type === 'focus' || message.type === 'set-language') return;
  const current = ++generation;
  receive({
    type: 'progress',
    progress: {
      phase: message.type === 'replace' ? 'replace' : 'scan',
      done: 0,
      total: 1,
      label: message.type === 'replace' ? msg('demo.replacing') : msg('demo.scanning'),
    },
  });
  setTimeout(() => {
    if (current !== generation) return;
    if (message.type === 'inventory') {
      latest = null;
      receive({
        type: 'inventory-result',
        result: {
          options: message.options,
          pageId: context.pageId,
          selectionIds: [],
          pages: 1,
          warnings: [],
          scanned: scenario === 'empty' ? 0 : 8,
          unreadable: 0,
          families: scenario === 'empty' ? [] : [{ family: 'PingFang SC', layers: 8 }],
        },
      });
    } else if (message.type === 'scan') {
      latest = sampleScan(message.options);
      receive({ type: 'scan-result', result: latest });
    } else if (message.type === 'replace' && latest) {
      receive({
        type: 'report',
        report: makeReport(
          latest,
          [
            ...latest.layers.map((l, i) => ({
              id: l.id,
              name: l.name,
              pageName: l.pageName,
              type: 'layer' as const,
              status:
                scenario === 'failure' && i === 1 ? ('failed' as const) : ('success' as const),
              replacedRanges: scenario === 'failure' && i === 1 ? 0 : 1,
              totalRanges: 1,
              messages:
                scenario === 'failure' && i === 1
                  ? [msg('demo.override')]
                  : scenario === 'failure' && i === 2
                    ? [msg('demo.height')]
                    : [],
              layoutChanged: scenario === 'failure' && i === 2,
            })),
            ...latest.styles.map((s) => ({
              id: s.id,
              name: s.name,
              pageName: '',
              type: 'style' as const,
              status: 'success' as const,
              replacedRanges: 1,
              totalRanges: 1,
              messages: [],
              layoutChanged: false,
            })),
          ],
          Date.now() - 320,
        ),
      });
    }
  }, 650);
}

// Only the bundled sample document uses translation keys for names and text.
// Never run real Figma data through this projection.
export function demoView(
  locale: Locale,
  context: Context | null,
  scan: ScanResult | null,
  report: ReplacementReport | null,
) {
  const name = (key: string) => translate(locale, key as Key);
  return {
    context: context && {
      ...context,
      fileName: name(context.fileName),
      pageName: name(context.pageName),
    },
    scan: scan && {
      ...scan,
      layers: scan.layers.map((layer) => ({
        ...layer,
        name: name(layer.name),
        pageName: name(layer.pageName),
        frameName: name(layer.frameName),
        ranges: layer.ranges.map((range) => {
          const characters = name(range.characters);
          return { ...range, characters, end: characters.length };
        }),
      })),
      styles: scan.styles.map((style) => ({ ...style, name: name(style.name) })),
    },
    report: report && {
      ...report,
      items: report.items.map((item) => ({
        ...item,
        name: name(item.name),
        pageName: item.type === 'style' ? '' : name(item.pageName),
      })),
    },
  };
}
