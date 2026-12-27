// Map cards on the race set-up screen: a track outline as inline SVG.

/** SVG of an outline from trackOutline() (numbers only, so nothing needs escaping). */
export function outlineSvg(outline, closed) {
  const head = '<svg class="map-thumb" viewBox="0 0 100 100" aria-hidden="true">';
  if (!outline?.length) return head + '</svg>';
  const parts = [];
  for (let i = 0; i + 1 < outline.length; i += 2) parts.push(`${i ? 'L' : 'M'}${Number(outline[i])} ${Number(outline[i + 1])}`);
  return `${head}<path d="${parts.join(' ')}${closed ? ' Z' : ''}"/></svg>`;
}
