// Font comparison (2026-12-16): the Adobe Fonts kit is gone (404), so the page shows system fallbacks. Three
// open-licensed (SIL OFL 1.1) pairs, self-hosted from public/brand/fonts (no third-party requests), shown only on a
// preview with ?demo=font-a|font-b|font-c. Production keeps the current look until Rik picks one.
const F = '/brand/fonts/';
export const FONT_PAIRS = {
  a: { name: 'Source Serif 4 + Source Sans 3',
    display: { family: 'Source Serif 4', files: { 400: 'source-serif-4-latin-400-normal.woff2', 500: 'source-serif-4-latin-500-normal.woff2' } },
    body: { family: 'Source Sans 3', files: { 400: 'source-sans-3-latin-400-normal.woff2', 600: 'source-sans-3-latin-600-normal.woff2', 700: 'source-sans-3-latin-700-normal.woff2' } } },
  b: { name: 'Playfair Display + Lato',
    display: { family: 'Playfair Display', files: { 400: 'playfair-display-latin-400-normal.woff2', 500: 'playfair-display-latin-500-normal.woff2' } },
    // Lato has no 600: the 700 file serves 600 too.
    body: { family: 'Lato', files: { 400: 'lato-latin-400-normal.woff2', 600: 'lato-latin-700-normal.woff2', 700: 'lato-latin-700-normal.woff2' } } },
  c: { name: 'Cormorant Garamond + Fira Sans',
    display: { family: 'Cormorant Garamond', files: { 400: 'cormorant-garamond-latin-400-normal.woff2', 500: 'cormorant-garamond-latin-500-normal.woff2' } },
    body: { family: 'Fira Sans', files: { 400: 'fira-sans-latin-400-normal.woff2', 600: 'fira-sans-latin-600-normal.woff2', 700: 'fira-sans-latin-700-normal.woff2' } } },
};

export const fontDemoKey = (demo) => (/^font-[abc]$/.test(demo || '') ? demo.slice(5) : null);

// <style> for the head: @font-face per file, the two CSS variables, and lining tabular figures for times and numbers.
export function fontStyle(key) {
  const p = FONT_PAIRS[key];
  if (!p) return '';
  const faces = [p.display, p.body].flatMap((f) => Object.entries(f.files).map(([w, file]) =>
    `@font-face{font-family:"${f.family}";font-style:normal;font-weight:${w};font-display:swap;src:url(${F}${file}) format("woff2")}`)).join('');
  return `<style>${faces}:root{--display:"${p.display.family}",ui-serif,Georgia,serif;--body:"${p.body.family}",ui-sans-serif,system-ui,sans-serif}
body,h1,h2,h3,h4,.greet,.g-time,#clock,.mc-time,.tleft,.pc-when,.phone{font-variant-numeric:lining-nums tabular-nums}</style>`;
}
