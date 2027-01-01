import { msg, MessageError } from '../i18n';
import type {
  FontFamily,
  FontInventory,
  ScanCoverage,
  ScanRange,
  LayerRecord,
  Progress,
  ScanOptions,
  ScanResult,
  StyleRecord,
  TextRange,
  WeightMapping,
} from '../types';
import { matchFont, styleWeight } from './fontMatcher';
import { checkCancelled, errorMessage, mappingKey, yieldToUI, type Operation } from './utils';

export type TextLayer = TextNode | TextPathNode;
export const isText = (node: BaseNode): node is TextLayer =>
  node.type === 'TEXT' || node.type === 'TEXT_PATH';
export function textSegments(node: TextLayer) {
  try {
    return node.getStyledTextSegments(['fontName', 'fontSize', 'fontWeight', 'textStyleId']);
  } catch {
    // A missing source font may still expose its stored family/style without computed weight.
    return node.getStyledTextSegments(['fontName', 'fontSize', 'textStyleId']).map((segment) => ({
      ...segment,
      fontWeight: segment.fontName.variationSettings?.wght ?? styleWeight(segment.fontName.style),
    }));
  }
}
export function fingerprint(node: TextLayer) {
  return JSON.stringify(
    node.characters.length === 0
      ? [node.characters, node.fontName]
      : [node.characters, textSegments(node)],
  );
}
export function effectivelyVisible(node: BaseNode): boolean {
  let current: BaseNode | null = node;
  while (current && current.type !== 'DOCUMENT') {
    if ('visible' in current && !current.visible) return false;
    current = current.parent;
  }
  return true;
}
export function remainsInScope(node: BaseNode, scan: ScanResult): boolean {
  if (node.removed || (!scan.options.includeHidden && !effectivelyVisible(node))) return false;
  let current: BaseNode | null = node;
  let selectedAncestor = false;
  while (current && current.type !== 'DOCUMENT') {
    if (scan.selectionIds.includes(current.id)) selectedAncestor = true;
    if (current.type === 'PAGE') {
      return (
        scan.options.scope === 'file' ||
        (current.id === scan.pageId && (scan.options.scope !== 'selection' || selectedAncestor))
      );
    }
    current = current.parent;
  }
  return false;
}
function ancestry(node: BaseNode) {
  let current = node.parent;
  let component = false,
    instance = false,
    frameName = '—';
  while (current && current.type !== 'PAGE' && current.type !== 'DOCUMENT') {
    if (current.type === 'COMPONENT') component = true;
    if (current.type === 'INSTANCE') instance = true;
    if (frameName === '—' && ['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION'].includes(current.type))
      frameName = current.name;
    current = current.parent;
  }
  return {
    component,
    instance,
    frameName,
    pageId: current?.id ?? '',
    pageName: current?.name ?? '',
  };
}
export function selectionRoots(nodes: readonly SceneNode[]) {
  const ids = new Set(nodes.map((node) => node.id));
  return nodes.filter((node) => {
    let parent = node.parent;
    while (parent && parent.type !== 'PAGE' && parent.type !== 'DOCUMENT') {
      if (ids.has(parent.id)) return false;
      parent = parent.parent;
    }
    return true;
  });
}
export function collectTextNodes(root: PageNode | SceneNode): TextLayer[] {
  if (isText(root)) return [root];
  if (!('findAllWithCriteria' in root)) return [];
  try {
    return root.findAllWithCriteria({ types: ['TEXT', 'TEXT_PATH'] });
  } catch {
    return root.findAllWithCriteria({ types: ['TEXT'] });
  }
}
async function visitTextLayers(
  options: ScanRange,
  operation: Operation,
  progress: (p: Progress) => void,
  visit: (node: TextLayer) => void,
): Promise<ScanCoverage> {
  const originPage = figma.currentPage;
  const selection = [...originPage.selection];
  if (options.scope === 'selection' && selection.length === 0)
    throw new MessageError(msg('engine.select'));
  const result: ScanCoverage = {
    pageId: originPage.id,
    selectionIds: selection.map((n) => n.id).sort(),
    pages: 0,
    scanned: 0,
    warnings: [],
  };
  const pages = options.scope === 'file' ? [...figma.root.children] : [originPage];
  const seen = new Set<string>();
  figma.skipInvisibleInstanceChildren = false;
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    checkCancelled(operation);
    const page = pages[pageIndex];
    progress({
      phase: 'scan',
      done: pageIndex,
      total: pages.length,
      label: msg('engine.scanPage', { page: page.name }),
    });
    try {
      await page.loadAsync();
      checkCancelled(operation);
      const roots = options.scope === 'selection' ? selectionRoots(selection) : [page];
      const nodes: TextLayer[] = [];
      for (const root of roots) for (const node of collectTextNodes(root)) nodes.push(node);
      for (let index = 0; index < nodes.length; index++) {
        if (index % 50 === 0) {
          await yieldToUI();
          checkCancelled(operation);
          progress({
            phase: 'scan',
            done: pageIndex + index / Math.max(1, nodes.length),
            total: pages.length,
            label: msg('engine.checked', { page: page.name, n: result.scanned }),
          });
        }
        const node = nodes[index];
        if (seen.has(node.id) || (!options.includeHidden && !effectivelyVisible(node))) continue;
        seen.add(node.id);
        result.scanned++;
        visit(node);
      }
      result.pages++;
    } catch (error) {
      checkCancelled(operation);
      result.warnings.push(
        msg('engine.pageFailed', { page: page.name, detail: errorMessage(error) }),
      );
    }
  }
  checkCancelled(operation);
  if (!scopeStillCurrent({ ...result, options }))
    throw new MessageError(msg('engine.scopeChanged'));
  return result;
}

export async function scanUsedFonts(
  options: ScanRange,
  operation: Operation,
  progress: (p: Progress) => void,
): Promise<FontInventory> {
  const counts = new Map<string, number>();
  let unreadable = 0;
  const coverage = await visitTextLayers(options, operation, progress, (node) => {
    try {
      // Query font names only. Missing fonts and mixed-weight runs still identify their families.
      const names = node.characters.length
        ? node.getStyledTextSegments(['fontName']).map((run) => run.fontName.family)
        : node.fontName === figma.mixed
          ? []
          : [node.fontName.family];
      for (const family of new Set(names)) counts.set(family, (counts.get(family) ?? 0) + 1);
    } catch {
      unreadable++;
    }
  });
  const families = Array.from(counts, ([family, layers]) => ({ family, layers }));
  families.sort((a, b) => b.layers - a.layers || (a.family < b.family ? -1 : 1));
  return { ...coverage, options, families, unreadable };
}
export async function scanDocument(
  options: ScanOptions,
  target: FontFamily,
  operation: Operation,
  progress: (p: Progress) => void,
): Promise<ScanResult> {
  const layers: LayerRecord[] = [];
  const mappings = new Map<string, WeightMapping>();
  const remember = (font: FontName, weight: number | null) => {
    const key = mappingKey(font, weight);
    if (!mappings.has(key)) mappings.set(key, matchFont(font, weight, target));
    return key;
  };
  const coverage = await visitTextLayers(options, operation, progress, (node) => {
    const context = ancestry(node);
    try {
      const ranges: TextRange[] = [];
      if (
        node.characters.length === 0 &&
        node.fontName !== figma.mixed &&
        node.fontName.family === options.source
      ) {
        const font = node.fontName;
        let weight = font.variationSettings?.wght ?? styleWeight(font.style);
        try {
          if (typeof node.fontWeight === 'number') weight = node.fontWeight;
        } catch {
          /* Use stored style weight for missing fonts. */
        }
        ranges.push({
          start: 0,
          end: 0,
          characters: '',
          font,
          weight,
          fontSize: typeof node.fontSize === 'number' ? node.fontSize : 0,
          mappingKey: remember(font, weight),
        });
      } else {
        for (const segment of textSegments(node)) {
          if (segment.fontName.family !== options.source) continue;
          const weight =
            typeof segment.fontWeight === 'number'
              ? segment.fontWeight
              : styleWeight(segment.fontName.style);
          ranges.push({
            start: segment.start,
            end: segment.end,
            characters: segment.characters,
            font: segment.fontName,
            weight,
            fontSize: segment.fontSize,
            mappingKey: remember(segment.fontName, weight),
          });
        }
      }
      if (ranges.length)
        layers.push({
          id: node.id,
          name: node.name,
          kind: node.type,
          ...context,
          ranges,
          fingerprint: fingerprint(node),
          width: node.width,
          height: node.height,
          missingFont: node.hasMissingFont,
        });
    } catch (error) {
      layers.push({
        id: node.id,
        name: node.name,
        kind: node.type,
        ...context,
        ranges: [],
        fingerprint: '',
        width: node.width,
        height: node.height,
        missingFont: false,
        error: msg('engine.readFailed', { detail: errorMessage(error) }),
      });
    }
  });
  const result: ScanResult = {
    ...coverage,
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    options: { ...options },
    layers,
    styles: [],
    mappings: [],
    createdAt: new Date().toISOString(),
  };
  if (options.syncStyles) {
    const styles = await figma.getLocalTextStylesAsync();
    for (const style of styles) {
      if (style.remote || style.fontName.family !== options.source) continue;
      const font = style.fontName;
      const weight = font.variationSettings?.wght ?? styleWeight(font.style);
      const record: StyleRecord = {
        id: style.id,
        name: style.name,
        font,
        mappingKey: remember(font, weight),
        fingerprint: JSON.stringify(font),
      };
      result.styles.push(record);
    }
  }
  checkCancelled(operation);
  if (!scopeStillCurrent(result)) throw new MessageError(msg('engine.scopeChanged'));
  result.mappings = [...mappings.values()];
  if (result.layers.some((n) => n.component)) result.warnings.push(msg('engine.components'));
  if (result.styles.length) result.warnings.push(msg('engine.styles', { n: result.styles.length }));
  return result;
}

export function scopeStillCurrent(snapshot: ScanCoverage & { options: ScanRange }): boolean {
  if (snapshot.options.scope === 'file') return true;
  if (snapshot.pageId !== figma.currentPage.id) return false;
  if (snapshot.options.scope !== 'selection') return true;
  const selected = figma.currentPage.selection.map((node) => node.id).sort();
  return (
    selected.length === snapshot.selectionIds.length &&
    selected.every((id, index) => id === snapshot.selectionIds[index])
  );
}
