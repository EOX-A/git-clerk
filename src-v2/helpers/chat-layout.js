/**
 * Constrain floating chat panel coordinates and dimensions within the viewport
 * with an 8 px margin, yielding minimum sizes when the window is smaller.
 *
 * @param {{ x: number, y: number, w: number, h: number }} bounds - Proposed floating panel rectangle in pixels.
 * @param {number} width - Available container or viewport width in pixels.
 * @param {number} height - Available container or viewport height in pixels.
 * @returns {{ x: number, y: number, w: number, h: number }} Clamped floating panel rectangle.
 */
// Minimum sizes yield to the available space on short or narrow windows.
export const clampFloatingBounds = ({ x, y, w, h }, width, height) => {
  const maxW = Math.max(1, width - 16);
  const top = 8;
  const maxH = Math.max(1, height - top - 8);
  const nextW = Math.max(Math.min(320, maxW), Math.min(w, maxW));
  const nextH = Math.max(
    Math.min(360, Math.round(height * 0.6), maxH),
    Math.min(h, maxH),
  );

  return {
    x: Math.max(8, Math.min(x, width - nextW - 8)),
    y: Math.max(top, Math.min(y, height - nextH - 8)),
    w: nextW,
    h: nextH,
  };
};

/**
 * Compute the default bottom-right floating chat panel bounds for a given
 * viewport size, clamped to keep margins intact on small screens.
 *
 * @param {number} width - Available container or viewport width in pixels.
 * @param {number} height - Available container or viewport height in pixels.
 * @returns {{ x: number, y: number, w: number, h: number }} Initial floating panel rectangle.
 */
export const initialFloatingBounds = (width, height) => {
  const w = 480;
  const h = Math.round(height * 0.6);

  return clampFloatingBounds(
    { x: width - w - 24, y: height - h - 24, w, h },
    width,
    height,
  );
};

/**
 * Clamp the docked chat panel width between 320 px and a maximum that preserves
 * at least 380 px for the adjacent file workspace.
 *
 * @param {number} width - Requested docked chat width in pixels.
 * @param {number} containerWidth - Total workspace container width in pixels.
 * @returns {number} Clamped docked panel width in pixels.
 */
export const clampDockedWidth = (width, containerWidth) =>
  Math.max(320, Math.min(width, containerWidth - 380));

/**
 * Apply pointer drag deltas to a floating chat panel's edges or corners and
 * clamp the resulting position and size while keeping opposite edges anchored.
 *
 * @param {{ x: number, y: number, w: number, h: number }} bounds - Starting floating panel rectangle when the drag began.
 * @param {string} direction - Cardinal/ordinal handle direction string (combinations of `"t"`, `"r"`, `"b"`, `"l"`).
 * @param {number} dx - Horizontal pointer delta in pixels.
 * @param {number} dy - Vertical pointer delta in pixels.
 * @param {number} width - Available container or viewport width in pixels.
 * @param {number} height - Available container or viewport height in pixels.
 * @returns {{ x: number, y: number, w: number, h: number }} Resized and clamped floating panel rectangle.
 */
export const resizeFloatingBounds = (
  bounds,
  direction,
  dx,
  dy,
  width,
  height,
) => {
  const next = { ...bounds };
  if (direction.includes("r")) next.w += dx;
  if (direction.includes("l")) next.w -= dx;
  if (direction.includes("b")) next.h += dy;
  if (direction.includes("t")) next.h -= dy;

  // Clamp dimensions first, then anchor the right or bottom edge when dragging from the left or top.
  const size = clampFloatingBounds(next, width, height);
  if (direction.includes("l")) size.x = bounds.x + bounds.w - size.w;
  if (direction.includes("t")) size.y = bounds.y + bounds.h - size.h;

  return clampFloatingBounds(size, width, height);
};
