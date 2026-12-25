import { BASE_PATH } from './constants';

// The font files, served by this app at /fonts/<file> (src/app/fonts/[file]/route.ts).
// Lausanne has only a regular file, so the browser makes the bold weight itself.
export const FONT_FILES = {
  'Helvetica.ttf': { family: 'App Helvetica', weight: 400, format: 'truetype', mime: 'font/ttf' },
  'Helvetica-Bold.ttf': { family: 'App Helvetica', weight: 700, format: 'truetype', mime: 'font/ttf' },
  'Lausanne-Regular.otf': { family: 'App Lausanne', weight: 400, format: 'opentype', mime: 'font/otf' },
} as const;

export type FontFile = keyof typeof FONT_FILES;
export const isFontFile = (name: string): name is FontFile => Object.hasOwn(FONT_FILES, name);

// Made here and not in globals.css, because the address must contain the base path.
export const FONT_FACE_CSS = Object.entries(FONT_FILES).map(([file, f]) =>
  `@font-face{font-family:"${f.family}";src:url("${BASE_PATH}/fonts/${file}") format("${f.format}");font-weight:${f.weight};font-style:normal;font-display:swap}`,
).join('');
