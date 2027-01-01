import type { Locale, Message } from '../i18n';
export type Scope = 'page' | 'file' | 'selection';
export interface FontRef {
  family: string;
  style: string;
  variationSettings?: Record<string, number>;
}
export interface FontFamily {
  family: string;
  styles: string[];
  axes: string[];
}
export interface ScanOptions {
  scope: Scope;
  source: string;
  target: string;
  includeHidden: boolean;
  syncStyles: boolean;
}
export type ScanRange = Pick<ScanOptions, 'scope' | 'includeHidden'>;
export interface ScanCoverage {
  pageId: string;
  selectionIds: string[];
  pages: number;
  scanned: number;
  warnings: Message[];
}
export interface FontInventory extends ScanCoverage {
  options: ScanRange;
  families: { family: string; layers: number }[];
  unreadable: number;
}
export interface TextRange {
  start: number;
  end: number;
  characters: string;
  font: FontRef;
  weight: number | null;
  fontSize: number;
  mappingKey: string;
}
export interface LayerRecord {
  id: string;
  name: string;
  pageId: string;
  pageName: string;
  frameName: string;
  kind: 'TEXT' | 'TEXT_PATH';
  ranges: TextRange[];
  fingerprint: string;
  width: number;
  height: number;
  missingFont: boolean;
  component: boolean;
  instance: boolean;
  error?: Message;
}
export interface StyleRecord {
  id: string;
  name: string;
  font: FontRef;
  mappingKey: string;
  fingerprint: string;
}
export type MatchKind = 'exact' | 'variable' | 'approximate' | 'manual' | 'unresolved';
export interface WeightMapping {
  key: string;
  source: FontRef;
  weight: number | null;
  target: FontRef | null;
  kind: MatchKind;
  reason: Message;
}
export interface ScanResult extends ScanCoverage {
  id: string;
  options: ScanOptions;
  layers: LayerRecord[];
  styles: StyleRecord[];
  mappings: WeightMapping[];
  createdAt: string;
}
export type ItemStatus = 'success' | 'partial' | 'failed' | 'skipped' | 'cancelled';
export interface ReportItem {
  id: string;
  name: string;
  pageName: string;
  type: 'layer' | 'style';
  status: ItemStatus;
  replacedRanges: number;
  totalRanges: number;
  messages: Message[];
  layoutChanged: boolean;
}
export interface ReplacementReport {
  scanId: string;
  source: string;
  target: string;
  scope: Scope;
  items: ReportItem[];
  success: number;
  partial: number;
  failed: number;
  skipped: number;
  cancelled: number;
  styleSuccess: number;
  styleFailed: number;
  styleSkipped: number;
  styleCancelled: number;
  replacedRanges: number;
  layoutChanged: number;
  durationMs: number;
  finishedAt: string;
}
export interface Context {
  fileName: string;
  pageName: string;
  pageId: string;
  selectionCount: number;
}
export interface Progress {
  phase: 'scan' | 'load' | 'replace';
  done: number;
  total: number;
  label: Message;
}
export type UIMessage =
  | { type: 'init' }
  | { type: 'set-language'; locale: Locale }
  | { type: 'inventory'; options: ScanRange }
  | { type: 'scan'; options: ScanOptions }
  | { type: 'replace'; scanId: string; mappings: WeightMapping[]; acknowledge: boolean }
  | { type: 'cancel' }
  | { type: 'focus'; id: string };
export type PluginMessage =
  | { type: 'language'; locale: Locale }
  | { type: 'language-save-error'; locale: Locale }
  | { type: 'init'; context: Context; fonts: FontFamily[] }
  | { type: 'context'; context: Context }
  | { type: 'font-list-error'; message: Message }
  | { type: 'inventory-result'; result: FontInventory }
  | { type: 'progress'; progress: Progress }
  | { type: 'scan-result'; result: ScanResult }
  | { type: 'report'; report: ReplacementReport }
  | { type: 'invalidated'; reason: Message }
  | { type: 'cancelled' }
  | { type: 'error'; message: Message };
