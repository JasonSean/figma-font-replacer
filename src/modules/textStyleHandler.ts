import { msg, MessageError } from '../i18n';
import type { FontRef, StyleRecord } from '../types';

export async function resolveLocalStyle(record: StyleRecord) {
  const style = await figma.getStyleByIdAsync(record.id);
  if (!style || style.type !== 'TEXT' || style.remote)
    throw new MessageError(msg('engine.styleDeleted'));
  return style;
}
export function applyTextStyle(style: TextStyle, target: FontRef) {
  style.fontName = target;
}
