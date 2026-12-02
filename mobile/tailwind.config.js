/**
 * Design tokens — copied 1:1 from the prototype (frontend/js/tailwind-config.js), measured on the ecrana mockups.
 * Same Tailwind version as the prototype (3.4.17), so the prototype's classes work unchanged.
 * Any change here must be made in the prototype too, or the two drift apart.
 *
 * Colours are CSS variables (RGB channels) so the dark theme can flip them (added 25/10/2026): the light values and
 * the dark palette live in src/global.css. `white` points at the surface token so bg-white cards become dark surfaces;
 * text/border meant to stay light use text-[#fff]/arbitrary values. Colours needed as JS strings (icon fills, native
 * props) are NOT read from here — see src/shared/theme/tokens.ts (its own light + dark palette + useColors()).
 */
const c = (name) => `rgb(var(${name}) / <alpha-value>)`;
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  // Manual light / dark control (colorScheme.set from Paramètres); « système » toggles the class from the OS.
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: c('--c-brand'), // CTA fill (sampled on #6 « Log in »)
          strong: c('--c-brand-strong'), // yellow text links
          soft: c('--c-brand-soft'), // selected tints, banners
          softer: c('--c-brand-softer'), // light yellow cards
        },
        ink: c('--c-ink'),
        muted: c('--c-muted'),
        faint: c('--c-faint'),
        line: c('--c-line'),
        field: c('--c-field'),
        canvas: c('--c-canvas'),
        frame: c('--c-frame'),
        surface: c('--c-surface'),
        white: c('--c-surface'), // bg-white → card/sheet surface (flips in dark); stay-light text uses text-[#fff]
        success: { DEFAULT: c('--c-success'), soft: c('--c-success-soft') },
        danger: { DEFAULT: c('--c-danger'), soft: c('--c-danger-soft') },
        info: { DEFAULT: c('--c-info'), soft: c('--c-info-soft') },
      },
      // Native fonts have one family per weight: see src/shared/theme/fonts.ts.
      fontFamily: {
        display: ['Satoshi_700Bold', 'System'],
        sans: ['Inter_400Regular', 'System'],
      },
      borderRadius: { card: '18px', tile: '14px' },
      boxShadow: {
        card: '0 1px 2px rgba(17,17,17,0.04), 0 4px 14px rgba(17,17,17,0.04)',
      },
      maxWidth: { app: '430px' },
    },
  },
};
