import {
  msg,
  MessageError,
  defaultLocale,
  isLocale,
  languageStorageKey,
  format,
  type Locale,
  translate,
} from './i18n';
import type {
  Context,
  FontFamily,
  FontInventory,
  PluginMessage,
  ScanResult,
  UIMessage,
} from './types';
import { scanDocument, scanUsedFonts, scopeStillCurrent } from './modules/scanner';
import { replaceFonts } from './modules/replacer';
import { CancelledError, errorMessage, waitForFont, type Operation } from './modules/utils';

figma.showUI(__html__, {
  width: 420,
  height: 640,
  themeColors: true,
  title: translate(defaultLocale, 'app.name'),
});
let fonts: FontFamily[] = [];
let scan: ScanResult | null = null;
let inventory: FontInventory | null = null;
let catalogRequest: Promise<FontFamily[]> | null = null;
let operation: Operation | null = null;
let bridgeId = '';
const send = (message: PluginMessage) => {
  if (bridgeId) figma.ui.postMessage({ ...message, bridgeId });
};
// A late storage read must not override a choice made while the plugin is connecting.
let language: Locale = defaultLocale;
let languageRevision = 0;
let pendingSave = Promise.resolve();
async function restoreLanguage() {
  if (!languageRevision) {
    try {
      const saved = await figma.clientStorage.getAsync(languageStorageKey);
      if (!languageRevision && isLocale(saved)) language = saved;
    } catch {
      /* Storage is optional during startup. */
    }
  }
  send({ type: 'language', locale: language });
}
let lastProgressAt = 0;
let lastPhase = '';
const sendProgress = (progress: import('./types').Progress) => {
  const now = Date.now();
  if (
    progress.phase !== lastPhase ||
    now - lastProgressAt >= 80 ||
    progress.done >= progress.total
  ) {
    lastProgressAt = now;
    lastPhase = progress.phase;
    send({ type: 'progress', progress });
  }
};
const context = (): Context => ({
  fileName: figma.root.name,
  pageName: figma.currentPage.name,
  pageId: figma.currentPage.id,
  selectionCount: figma.currentPage.selection.length,
});
function contextChanged() {
  send({ type: 'context', context: context() });
  if (operation) return;
  if ((scan && !scopeStillCurrent(scan)) || (inventory && !scopeStillCurrent(inventory))) {
    scan = null;
    inventory = null;
    send({ type: 'invalidated', reason: msg('host.changed') });
  }
}
figma.on('currentpagechange', contextChanged);
figma.on('selectionchange', contextChanged);

async function listFamilies(): Promise<FontFamily[]> {
  const available = await waitForFont(figma.listAvailableFontsAsync(), { cancelled: false });
  const families = new Map<string, FontFamily>();
  for (const { fontName } of available) {
    let family = families.get(fontName.family);
    if (!family) {
      family = {
        family: fontName.family,
        styles: [],
        axes: Object.keys(fontName.variationSettings ?? {}),
      };
      families.set(fontName.family, family);
    }
    if (!family.styles.includes(fontName.style)) family.styles.push(fontName.style);
  }
  if (!families.size) throw new MessageError(msg('app.emptyCatalog'));
  // Use a stable code-point order in the plugin sandbox, which may lack Intl.
  return Array.from(families.values()).sort((a, b) => (a.family < b.family ? -1 : 1));
}

async function initialize() {
  try {
    send({ type: 'context', context: context() });
    if (!fonts.length) {
      const pending = catalogRequest ?? listFamilies();
      catalogRequest = pending;
      try {
        fonts = await pending;
      } finally {
        if (catalogRequest === pending) catalogRequest = null;
      }
    }
    send({ type: 'init', context: context(), fonts });
  } catch (error) {
    send({ type: 'font-list-error', message: errorMessage(error) });
  }
}

figma.ui.onmessage = async (message: UIMessage & { bridgeId: string }) => {
  if (!message || typeof message.type !== 'string') return;
  if (typeof message.bridgeId !== 'string' || !message.bridgeId) return;
  if (message.type === 'init') {
    bridgeId = message.bridgeId;
    void restoreLanguage();
    return initialize();
  }
  if (message.bridgeId !== bridgeId) return;
  if (message.type === 'set-language') {
    const next = message.locale;
    if (!isLocale(next)) return;
    language = next;
    const revision = ++languageRevision;
    // Serialize rapid toggles so the last user choice is the last persisted write.
    pendingSave = pendingSave
      .then(() => figma.clientStorage.setAsync(languageStorageKey, next))
      .catch(() => {
        if (revision === languageRevision) send({ type: 'language-save-error', locale: next });
      });
    return;
  }
  if (message.type === 'cancel') {
    if (operation) operation.cancelled = true;
    return;
  }
  if (operation) {
    send({ type: 'error', message: msg('host.wait') });
    return;
  }
  operation = { cancelled: false };
  try {
    if (message.type === 'inventory') {
      scan = null;
      inventory = null;
      if (!['page', 'selection', 'file'].includes(message.options.scope))
        throw new MessageError(msg('host.scope'));
      inventory = await scanUsedFonts(message.options, operation, sendProgress);
      send({ type: 'inventory-result', result: inventory });
    } else if (message.type === 'scan') {
      const options = message.options;
      if (
        !options ||
        !['page', 'file', 'selection'].includes(options.scope) ||
        typeof options.source !== 'string' ||
        typeof options.target !== 'string' ||
        !options.source.trim() ||
        options.source === options.target
      )
        throw new MessageError(msg('host.different'));
      const target = fonts.find((f) => f.family === options.target);
      if (!target) throw new MessageError(msg('host.enable'));
      // Only the chosen target needs an authoritative variable-axis lookup.
      try {
        target.axes = figma.getFontFamilyVariationAxes?.(target.family) ?? target.axes;
      } catch {
        /* Stored axes remain usable in older editors. */
      }
      scan = null;
      inventory = null;
      scan = await scanDocument(options, target, operation, sendProgress);
      send({ type: 'scan-result', result: scan });
    } else if (message.type === 'replace') {
      if (!scan || scan.id !== message.scanId) throw new MessageError(msg('host.expired'));
      const target = fonts.find((f) => f.family === scan!.options.target);
      if (!target) throw new MessageError(msg('host.unavailable'));
      const currentScan = scan;
      const report = await replaceFonts(
        currentScan,
        message.mappings,
        target,
        message.acknowledge,
        operation,
        sendProgress,
      );
      scan = null; // A preview can only be executed once.
      send({ type: 'report', report });
      figma.notify(
        format(
          language,
          msg('host.done', {
            ok: report.success,
            layers: report.partial + report.failed,
            styles: report.styleFailed + report.styleSkipped,
          }),
        ),
      );
    } else if (message.type === 'focus') {
      const node = await figma.getNodeByIdAsync(message.id);
      if (!node || node.type === 'DOCUMENT' || node.type === 'PAGE')
        throw new MessageError(msg('host.noLayer'));
      let page: BaseNode | null = node.parent;
      while (page && page.type !== 'PAGE') page = page.parent;
      if (!page || page.type !== 'PAGE') throw new MessageError(msg('host.noFocus'));
      await figma.setCurrentPageAsync(page);
      if (scan?.options.scope !== 'selection') figma.currentPage.selection = [node as SceneNode];
      figma.viewport.scrollAndZoomIntoView([node as SceneNode]);
    }
  } catch (error) {
    if (error instanceof CancelledError) {
      scan = null;
      send({ type: 'cancelled' });
    } else send({ type: 'error', message: errorMessage(error) });
  } finally {
    operation = null;
  }
};
