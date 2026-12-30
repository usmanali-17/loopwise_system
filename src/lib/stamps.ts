import type { CardDesign, StampIcon } from "./domain";

/** Stamp glyphs on a 24-unit grid. Shared by the web card (React) and the wallet strip images (sharp). */
export const ICON_PATHS: Record<StampIcon, string> = {
  ring: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm0 4.6a3.9 3.9 0 1 1 0 7.8 3.9 3.9 0 0 1 0-7.8Z",
  coffee: "M4 8h12.5v1.2H18a3.4 3.4 0 0 1 0 6.8h-1.9A5.5 5.5 0 0 1 11 19.5H9.5A5.5 5.5 0 0 1 4 14V8Zm12.5 3.2V14H18a1.4 1.4 0 0 0 0-2.8h-1.5ZM7 3.5h1.8v3H7v-3Zm4.2 0H13v3h-1.8v-3Z",
  scissors: "M6.5 3.8a3.2 3.2 0 1 0 1.7 5.9l2 2.3-2 2.3a3.2 3.2 0 1 0 1.6 1.5L20 4.5h-2.9l-5.4 6-1.9-2.1a3.2 3.2 0 0 0-3.3-4.6Zm0 1.9a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Zm0 10a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Zm7.2-2.2 3.4 6H20l-4.7-7.8-1.6 1.8Z",
  dumbbell: "M2.5 10h2V7.5h3v9h-3V14h-2v-4Zm14-2.5h3V10h2v4h-2v2.5h-3v-9ZM8.7 10.7h6.6v2.6H8.7v-2.6Z",
  bag: "M8 8V7a4 4 0 1 1 8 0v1h3l1 12.5H4L5 8h3Zm1.9 0h4.2V7a2.1 2.1 0 1 0-4.2 0v1Z",
  slice: "M12 3 3.5 9.5h17L12 3ZM3.5 11.2h17v3.3h-17v-3.3Zm0 5h17v3.8h-17v-3.8Z",
  star: "m12 2.8 2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3-4.8-4.3 6.4-.7L12 2.8Z",
  heart: "M12 20.3 4.6 13A4.9 4.9 0 0 1 11.6 6l.4.5.4-.5a4.9 4.9 0 0 1 7 7L12 20.3Z",
};

/** Rows of stamps that fill a box of the given shape as evenly as possible. */
export function stampRows(required: number, maxPerRow = 6): number[] {
  const rows = Math.ceil(required / maxPerRow);
  const base = Math.floor(required / rows), extra = required % rows;
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0));
}

export function stampStripSvg(d: Pick<CardDesign, "background" | "foreground" | "accent" | "icon">, stamps: number, required: number, width: number, height: number) {
  const rows = stampRows(required, required > 18 ? 10 : 6);
  const cell = Math.min((height * 0.92) / rows.length, (width * 0.94) / Math.max(...rows));
  const r = cell * 0.41;
  let i = 0, body = "";
  rows.forEach((n, y) => {
    for (let x = 0; x < n; x++, i++) {
      const cx = width / 2 + (x - (n - 1) / 2) * cell, cy = height / 2 + (y - (rows.length - 1) / 2) * cell, s = (r * 1.25) / 24;
      body += i < stamps
        ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${d.accent}"/><path transform="translate(${cx - 12 * s} ${cy - 12 * s}) scale(${s})" fill="${d.background}" fill-rule="evenodd" d="${ICON_PATHS[d.icon]}"/>`
        : `<circle cx="${cx}" cy="${cy}" r="${r - cell * 0.02}" fill="none" stroke="${d.foreground}" stroke-opacity=".45" stroke-width="${cell * 0.035}"/>`;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${d.background}"/>${body}</svg>`;
}
/** Used when a business has no logo. Drawn, not typeset: server images may have no fonts. */
export const markSvg = (size: number, bg: string, fg: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><rect width="24" height="24" fill="${bg}"/><path fill="${fg}" fill-rule="evenodd" d="${ICON_PATHS.ring}"/></svg>`;
