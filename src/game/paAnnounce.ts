/** Warehouse PA: subtitle + muffled chime (no recorded voice). */

export const PA_GO_TEXT = '本日も安全第一でお願いします';
export const PA_TIME_WARNING_TEXT = 'まもなく終了時間です';
export const PA_FEVER_TEXT = '只今よりピッキング加速タイムです';

/** Fire remaining-time PA the first time the clock reaches this. */
export const PA_TIME_WARNING_MS = 10_000;

/** How long the ticker stays on screen (ms). Must match the CSS animation. */
export const PA_DISPLAY_MS = 4200;

/** Wait after GO so the countdown fanfare lands first. */
export const PA_GO_DELAY_MS = 420;
