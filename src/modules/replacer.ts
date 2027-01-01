import { msg, MessageError, type Message } from '../i18n';
import type {
  FontFamily,
  FontRef,
  LayerRecord,
  Progress,
  ReportItem,
  ScanResult,
  WeightMapping,
} from '../types';
import { fingerprint, isText, remainsInScope, type TextLayer } from './scanner';
import { applyTextStyle, resolveLocalStyle } from './textStyleHandler';
import { makeReport } from './report';
import {
  checkCancelled,
  errorMessage,
  fontKey,
  sameFont,
  yieldToUI,
  waitForFont,
  type Operation,
} from './utils';

export function validateMappings(scan: ScanResult, mappings: WeightMapping[], target: FontFamily) {
  const map = new Map(mappings.map((m) => [m.key, m]));
  for (const expected of scan.mappings) {
    const mapping = map.get(expected.key);
    const font = mapping?.target;
    if (!font || font.family !== scan.options.target || !target.styles.includes(font.style))
      throw new MessageError(msg('engine.badTarget', { style: expected.source.style }));
    if (
      font.variationSettings &&
      Object.entries(font.variationSettings).some(
        ([axis, value]) => !target.axes.includes(axis) || !Number.isFinite(value),
      )
    )
      throw new MessageError(msg('engine.axes'));
  }
  return map;
}
export async function replaceFonts(
  scan: ScanResult,
  mappings: WeightMapping[],
  target: FontFamily,
  acknowledge: boolean,
  operation: Operation,
  progress: (p: Progress) => void,
) {
  const started = Date.now();
  const map = validateMappings(scan, mappings, target);
  if (
    (scan.warnings.length ||
      mappings.some((m) => m.kind === 'approximate' || m.kind === 'manual')) &&
    !acknowledge
  )
    throw new MessageError(msg('engine.ack'));
  if (scan.options.scope !== 'file' && figma.currentPage.id !== scan.pageId)
    throw new MessageError(msg('engine.pageChanged'));
  if (
    scan.options.scope === 'selection' &&
    JSON.stringify([...figma.currentPage.selection].map((n) => n.id).sort()) !==
      JSON.stringify(scan.selectionIds)
  )
    throw new MessageError(msg('engine.selectionChanged'));

  const items: ReportItem[] = [];
  const nodes = new Map<string, TextLayer>();
  const stale = new Set<string>();
  const styles = new Map<string, TextStyle>();
  // Resolve every record before any edits. Component/style propagation may alter later nodes.
  for (let i = 0; i < scan.layers.length; i++) {
    checkCancelled(operation);
    const record = scan.layers[i];
    if (record.error) continue;
    try {
      const node = await figma.getNodeByIdAsync(record.id);
      if (
        !node ||
        !isText(node) ||
        !remainsInScope(node, scan) ||
        fingerprint(node) !== record.fingerprint
      )
        stale.add(record.id);
      else nodes.set(record.id, node);
    } catch {
      stale.add(record.id);
    }
    if (i % 50 === 0) {
      progress({
        phase: 'load',
        done: i,
        total: scan.layers.length,
        label: msg('engine.checking'),
      });
      await yieldToUI();
    }
  }
  for (const record of scan.styles) {
    checkCancelled(operation);
    try {
      const style = await resolveLocalStyle(record);
      if (JSON.stringify(style.fontName) !== record.fingerprint) stale.add(record.id);
      else styles.set(record.id, style);
    } catch {
      stale.add(record.id);
    }
  }
  const fonts = new Map<string, FontRef>();
  for (const mapping of map.values())
    if (mapping.target) fonts.set(fontKey(mapping.target), mapping.target);
  const existingFonts = new Map<string, FontRef[]>();
  for (const [id, node] of nodes) {
    const runs = node.characters.length
      ? node.getStyledTextSegments(['fontName']).map((s) => s.fontName)
      : node.fontName === figma.mixed
        ? []
        : [node.fontName];
    existingFonts.set(id, runs);
    for (const f of runs) fonts.set(fontKey(f), f);
  }
  const loadFailures = new Map<string, Message>();
  let loaded = 0;
  for (const [key, font] of fonts) {
    checkCancelled(operation);
    progress({
      phase: 'load',
      done: loaded++,
      total: fonts.size,
      label: msg('engine.loading', { family: font.family, style: font.style }),
    });
    try {
      await waitForFont(figma.loadFontAsync(font), operation);
    } catch (error) {
      loadFailures.set(key, errorMessage(error));
    }
    await yieldToUI();
  }
  checkCancelled(operation);
  if (scan.options.scope !== 'file' && figma.currentPage.id !== scan.pageId)
    throw new MessageError(msg('engine.loadPage'));
  if (
    scan.options.scope === 'selection' &&
    JSON.stringify([...figma.currentPage.selection].map((n) => n.id).sort()) !==
      JSON.stringify(scan.selectionIds)
  )
    throw new MessageError(msg('engine.loadSelection'));
  figma.commitUndo();
  const total = scan.layers.length + scan.styles.length;
  let done = 0;
  for (const record of scan.layers) {
    if (!operation.cancelled && done % 20 === 0) await yieldToUI();
    const item: ReportItem = {
      id: record.id,
      name: record.name,
      pageName: record.pageName,
      type: 'layer',
      status: 'skipped',
      replacedRanges: 0,
      totalRanges: record.ranges.length,
      messages: [],
      layoutChanged: false,
    };
    items.push(item);
    if (operation.cancelled) {
      item.status = 'cancelled';
      item.messages.push(msg('engine.notProcessed'));
      continue;
    }
    progress({
      phase: 'replace',
      done: done++,
      total,
      label: msg('engine.replacing', { name: record.name }),
    });
    if (record.error) {
      item.status = 'failed';
      item.messages.push(record.error);
      continue;
    }
    if (stale.has(record.id)) {
      item.messages.push(msg('engine.stale'));
      continue;
    }
    const node = nodes.get(record.id)!;
    try {
      if (!remainsInScope(node, scan)) {
        item.messages.push(msg('engine.outside'));
        continue;
      }
      if (node.removed) throw new MessageError(msg('engine.deleted'));
      // Changing contents invalidates UTF-16 ranges; never apply old offsets to new text.
      const textSnapshot = JSON.parse(record.fingerprint)[0];
      if (node.characters !== textSnapshot) throw new MessageError(msg('engine.textChanged'));
      const missing = existingFonts.get(record.id)?.find((f) => loadFailures.has(fontKey(f)));
      let repaired = false;
      if (missing) {
        const complete =
          record.ranges.length > 0 &&
          record.ranges.every(
            (r, i) =>
              r.start === (i ? record.ranges[i - 1].end : 0) &&
              !!map.get(r.mappingKey)?.target &&
              !loadFailures.has(fontKey(map.get(r.mappingKey)!.target!)),
          ) &&
          record.ranges[record.ranges.length - 1].end === node.characters.length;
        if (fingerprint(node) !== record.fingerprint)
          throw new MessageError(msg('engine.formatChanged'));
        const preserved = node
          .getStyledTextSegments(['fontName', 'textStyleId'])
          .filter((r) => r.fontName.family !== scan.options.source);
        // If all untouched runs already share one loaded, unbound font, it is a safe
        // base for repairing missing fonts. Reapply targets only to the recorded ranges.
        const base = preserved[0]?.fontName;
        const canSeedMixed =
          base &&
          !loadFailures.has(fontKey(base)) &&
          !node.boundVariables?.fontFamily?.length &&
          preserved.every((r) => !r.textStyleId && sameFont(r.fontName, base));
        const targetsReady = record.ranges.every(
          (r) => !loadFailures.has(fontKey(map.get(r.mappingKey)!.target!)),
        );
        if (targetsReady && (complete || canSeedMixed)) {
          node.fontName = complete ? map.get(record.ranges[0].mappingKey)!.target! : base!;
          repaired = true;
        }
      }
      for (const range of record.ranges) {
        const font = map.get(range.mappingKey)!.target!;
        const matchesRange = (expected: FontRef, compare: (a: FontRef, b: FontRef) => boolean) => {
          if (!range.end) {
            const actual = node.fontName;
            return actual !== figma.mixed && compare(actual, expected);
          }
          const segments = node
            .getStyledTextSegments(['fontName'], range.start, range.end)
            .filter((s) => s.end > range.start && s.start < range.end);
          return (
            segments.length > 0 &&
            segments[0].start <= range.start &&
            segments[segments.length - 1].end >= range.end &&
            segments.every((s) => compare(s.fontName, expected))
          );
        };
        if (matchesRange(font, matchesAppliedFont)) {
          item.replacedRanges++;
          if (!repaired && !item.messages.some((m) => m.key === 'engine.propagated'))
            item.messages.push(msg('engine.propagated'));
          continue;
        }
        if (!repaired && !matchesRange(range.font, sameFont)) {
          item.messages.push(msg('engine.rangeChanged', { start: range.start, end: range.end }));
          continue;
        }
        const failure = loadFailures.get(fontKey(font));
        if (failure) {
          item.messages.push(msg('engine.loadFailed', { detail: failure }));
          continue;
        }
        try {
          if (range.end === 0) node.fontName = font;
          else node.setRangeFontName(range.start, range.end, font);
          if (!matchesRange(font, matchesAppliedFont))
            throw new MessageError(msg('engine.notApplied'));
          item.replacedRanges++;
        } catch (error) {
          item.messages.push(
            msg('engine.rangeError', {
              start: range.start,
              end: range.end,
              detail: errorMessage(error),
            }),
          );
        }
      }
      item.status =
        item.replacedRanges === item.totalRanges
          ? 'success'
          : item.replacedRanges
            ? 'partial'
            : 'failed';
      if ('textAutoResize' in node && node.textAutoResize === 'NONE')
        item.messages.push(msg('engine.fixed'));
      if (record.missingFont) item.messages.push(msg('engine.missingFont'));
    } catch (error) {
      item.status = item.replacedRanges ? 'partial' : 'failed';
      item.messages.push(errorMessage(error));
    }
  }
  // Apply styles after direct ranges, retaining already-scanned range boundaries.
  for (const record of scan.styles) {
    const item: ReportItem = {
      id: record.id,
      name: record.name,
      pageName: '',
      type: 'style',
      status: 'skipped',
      replacedRanges: 0,
      totalRanges: 1,
      messages: [],
      layoutChanged: false,
    };
    items.push(item);
    if (operation.cancelled) {
      item.status = 'cancelled';
      continue;
    }
    progress({
      phase: 'replace',
      done: done++,
      total,
      label: msg('engine.syncStyle', { name: record.name }),
    });
    if (stale.has(record.id)) {
      item.messages.push(msg('engine.styleChanged'));
      continue;
    }
    const font = map.get(record.mappingKey)!.target!;
    try {
      if (loadFailures.has(fontKey(font)))
        throw new MessageError(
          msg('engine.loadFailed', { detail: loadFailures.get(fontKey(font))! }),
        );
      const style = styles.get(record.id)!;
      if (JSON.stringify(style.fontName) !== record.fingerprint)
        throw new MessageError(msg('engine.styleStale'));
      applyTextStyle(style, font);
      if (!matchesAppliedFont(style.fontName, font))
        throw new MessageError(msg('engine.notApplied'));
      item.status = 'success';
      item.replacedRanges = 1;
    } catch (error) {
      item.status = 'failed';
      item.messages.push(errorMessage(error));
    }
    await yieldToUI();
  }
  await yieldToUI();
  const originalLayers = new Map(scan.layers.map((layer) => [layer.id, layer]));
  for (const item of items) {
    if (item.type !== 'layer' || !item.replacedRanges) continue;
    const record = originalLayers.get(item.id) as LayerRecord;
    const node = nodes.get(item.id);
    // Style synchronization and component propagation can supersede an earlier write.
    let verified = 0;
    try {
      if (node && !node.removed && node.characters === JSON.parse(record.fingerprint)[0]) {
        const segments = node.getStyledTextSegments(['fontName']);
        for (const range of record.ranges) {
          const expected = map.get(range.mappingKey)!.target!;
          if (!range.end) {
            if (node.fontName !== figma.mixed && matchesAppliedFont(node.fontName, expected))
              verified++;
            continue;
          }
          const actual = segments.filter((s) => s.start < range.end && s.end > range.start);
          if (
            actual.length &&
            actual[0].start <= range.start &&
            actual[actual.length - 1].end >= range.end &&
            actual.every((s) => matchesAppliedFont(s.fontName, expected))
          )
            verified++;
        }
      }
    } catch {
      /* An unreadable or removed node cannot count as verified. */
    }
    if (verified < item.replacedRanges) {
      item.replacedRanges = verified;
      item.status = verified ? 'partial' : 'failed';
      item.messages.push(msg('engine.verify'));
    }
    if (
      node &&
      !node.removed &&
      (Math.abs(node.width - record.width) > 0.5 || Math.abs(node.height - record.height) > 0.5)
    ) {
      item.layoutChanged = true;
      item.messages.push(
        msg('engine.size', {
          w: round(record.width),
          h: round(record.height),
          nw: round(node.width),
          nh: round(node.height),
        }),
      );
    }
  }
  figma.commitUndo();
  return makeReport(scan, items, started);
}
const round = (n: number) => Math.round(n * 10) / 10;
function matchesAppliedFont(actual: FontRef, expected: FontRef) {
  return (
    actual.family === expected.family &&
    actual.style === expected.style &&
    Object.entries(expected.variationSettings ?? {}).every(
      ([axis, value]) => Math.abs((actual.variationSettings?.[axis] ?? NaN) - value) < 0.01,
    )
  );
}
