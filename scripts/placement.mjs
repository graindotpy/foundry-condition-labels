/**
 * Where to put the labelled conditions panel (pure, no Foundry globals, so it can be unit tested).
 *
 * All rectangles are in screen pixels: { left, top, right, bottom }.
 */

/** Area two rectangles share. */
export function overlapArea(a, b) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return ((w > 0) && (h > 0)) ? (w * h) : 0;
}

const clamp = (v, min, max) => Math.min(Math.max(v, min), Math.max(min, max));

/**
 * Pick a spot for a box of the given size that stays inside the window and clear of Foundry's own panels.
 *
 * Each anchor is where the box would sit on one side of the token (the first one is preferred). For each anchor
 * the box may slide to just beside any obstacle, kept inside the window. The winner covers the least of the
 * obstacles (soft obstacles, such as the token HUD's own buttons, count for less), then moves the least from its
 * anchor; ties go to the earlier anchor.
 *
 * @param {object} args
 * @param {{width: number, height: number}} args.size
 * @param {Array<{side: string, left: number, top: number}>} args.anchors
 * @param {{width: number, height: number}} args.view
 * @param {Array<{left: number, top: number, right: number, bottom: number}>} [args.obstacles]
 * @param {Array<{left: number, top: number, right: number, bottom: number}>} [args.soft]
 * @param {number} [args.margin=8]
 * @param {number} [args.softWeight=0.25]
 * @returns {{side: string, left: number, top: number, covered: number, moved: number}}
 */
export function choosePlacement({ size, anchors, view, obstacles = [], soft = [], margin = 8, softWeight = 0.25 }) {
  const { width: w, height: h } = size;
  const maxLeft = view.width - margin - w;
  const maxTop = view.height - margin - h;
  const all = [...obstacles, ...soft];
  let best = null;
  anchors.forEach((anchor, order) => {
    const xs = new Set([anchor.left, ...all.flatMap(o => [o.left - margin - w, o.right + margin])]
      .map(x => Math.round(clamp(x, margin, maxLeft))));
    const ys = new Set([anchor.top, ...all.flatMap(o => [o.top - margin - h, o.bottom + margin])]
      .map(y => Math.round(clamp(y, margin, maxTop))));
    for ( const left of xs ) {
      for ( const top of ys ) {
        const box = { left, top, right: left + w, bottom: top + h };
        const covered = obstacles.reduce((s, o) => s + overlapArea(box, o), 0)
          + (softWeight * soft.reduce((s, o) => s + overlapArea(box, o), 0));
        const moved = Math.abs(left - anchor.left) + Math.abs(top - anchor.top);
        const c = { side: anchor.side, left, top, covered, moved, order };
        if ( !best || better(c, best) ) best = c;
      }
    }
  });
  if ( !best ) return null;
  const { order, ...out } = best;
  return out;
}

function better(a, b) {
  if ( Math.abs(a.covered - b.covered) > 0.5 ) return a.covered < b.covered;
  if ( Math.abs(a.moved - b.moved) > 0.5 ) return a.moved < b.moved;
  return a.order < b.order;
}
