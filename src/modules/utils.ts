import { msg, MessageError } from '../i18n';
import type { FontRef } from '../types';
export const yieldToUI = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
export const errorMessage = (error: unknown) =>
  error instanceof MessageError
    ? error.diagnostic
    : msg('host.raw', { detail: error instanceof Error ? error.message : String(error) });
export class CancelledError extends MessageError {
  constructor() {
    super(msg('engine.cancelled'));
  }
}
export interface Operation {
  cancelled: boolean;
}
export function checkCancelled(operation: Operation) {
  if (operation.cancelled) throw new CancelledError();
}
// Loading may outlive a cancellation; it only loads a font and never mutates a node.
export function waitForFont<T>(
  promise: Promise<T>,
  operation: Operation,
  timeoutMs = 20000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (operation.cancelled) {
        clearInterval(timer);
        reject(new CancelledError());
      } else if (Date.now() - started >= timeoutMs) {
        clearInterval(timer);
        reject(new MessageError(msg('engine.timeout')));
      }
    }, 100);
    promise.then(
      (value) => {
        clearInterval(timer);
        resolve(value);
      },
      (error) => {
        clearInterval(timer);
        reject(error);
      },
    );
  });
}
export function fontKey(font: FontRef) {
  return JSON.stringify([
    font.family,
    font.style,
    Object.entries(font.variationSettings ?? {}).sort(([a], [b]) => a.localeCompare(b)),
  ]);
}
export function mappingKey(font: FontRef, weight: number | null) {
  return JSON.stringify([fontKey(font), weight]);
}
export function sameFont(a: FontRef, b: FontRef) {
  return fontKey(a) === fontKey(b);
}
