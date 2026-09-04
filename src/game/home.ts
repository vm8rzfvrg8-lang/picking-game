import { GRID_H, TILE } from './constants';

/** Columns inserted left of the old warehouse map (amenity + home + START border). */
export const HOME_COLS = 11;

/** Amenity strip (decorative / non-walkable). */
export const HOME_AMENITY_X0 = 0;
export const HOME_AMENITY_X1 = 5;

/** Home block: work+counter art (blocked) above, receiving floor below. */
export const HOME_BLOCK_X0 = 6;
export const HOME_BLOCK_X1 = 9;

/** Wall column between home and START; open on receiving rows. */
export const HOME_BORDER_X = 10;

/** Counter art occupies these rows (4×4 image). */
export const HOME_COUNTER_Y0 = 1;
export const HOME_COUNTER_Y1 = 4;

/** Walkable receiving floor in front of the counter. */
export const HOME_RECEIVE_Y0 = 5;
export const HOME_RECEIVE_Y1 = 9;

export const HOME_COUNTER_URL = '/home-counter-4x4.png';
export const HOME_AMENITY_URL = '/amenity-strip-6x14.png';

export function isHomeAmenityCell(x: number, y: number): boolean {
  return x >= HOME_AMENITY_X0 && x <= HOME_AMENITY_X1 && y >= 0 && y < GRID_H;
}

export function isHomeCounterArtCell(x: number, y: number): boolean {
  return (
    x >= HOME_BLOCK_X0 &&
    x <= HOME_BLOCK_X1 &&
    y >= HOME_COUNTER_Y0 &&
    y <= HOME_COUNTER_Y1
  );
}

export function isHomeReceiveCell(x: number, y: number): boolean {
  return (
    x >= HOME_BLOCK_X0 &&
    x <= HOME_BLOCK_X1 &&
    y >= HOME_RECEIVE_Y0 &&
    y <= HOME_RECEIVE_Y1
  );
}

export function isHomeBorderOpenCell(x: number, y: number): boolean {
  return x === HOME_BORDER_X && y >= HOME_RECEIVE_Y0 && y <= HOME_RECEIVE_Y1;
}

/** Standing on the front row of the counter, ready to hold ↑. */
export function isAtHomeCounterFront(x: number, y: number): boolean {
  return x >= HOME_BLOCK_X0 && x <= HOME_BLOCK_X1 && y === HOME_RECEIVE_Y0;
}

/** Nav / CPU path targets: walkable cells directly in front of the counter. */
export const HOME_RECEIVE_CELLS: ReadonlyArray<{ x: number; y: number }> = (() => {
  const cells: { x: number; y: number }[] = [];
  for (let x = HOME_BLOCK_X0; x <= HOME_BLOCK_X1; x++) {
    cells.push({ x, y: HOME_RECEIVE_Y0 });
  }
  return cells;
})();

/** Preferred nav point for offscreen cursor while returning home. */
export function getHomeReceiveNavTarget(playerY: number): { x: number; y: number } {
  const y = Math.max(HOME_RECEIVE_Y0, Math.min(HOME_RECEIVE_Y1, playerY));
  const midX = Math.floor((HOME_BLOCK_X0 + HOME_BLOCK_X1) / 2);
  if (y === HOME_RECEIVE_Y0) return { x: midX, y };
  return { x: midX, y: HOME_RECEIVE_Y0 };
}

/** カウンター内の作業員頭上（吹き出しのとんがり先端）。 */
export function homeClerkSpeechWorldPos(_playerY?: number): { x: number; y: number } {
  const midX = (HOME_BLOCK_X0 + HOME_BLOCK_X1 + 1) / 2;
  // 4×4アート内の作業員はカウンター直上〜中段。頭の少し上にとんがりを置く。
  const workerHeadY = HOME_COUNTER_Y0 + 1.55;
  return {
    x: midX * TILE,
    y: workerHeadY * TILE,
  };
}
