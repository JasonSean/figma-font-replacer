import type { ScanResult, WeightMapping } from '../types';

// One source of truth for preview counts and the issue filter.
export function layerNeedsReview(layer: ScanResult['layers'][number], mappings: WeightMapping[]) {
  return Boolean(
    layer.error ||
      layer.missingFont ||
      layer.ranges.some((range) => {
        const mapping = mappings.find((m) => m.key === range.mappingKey);
        return !mapping?.target || !['exact', 'variable'].includes(mapping.kind);
      }),
  );
}
