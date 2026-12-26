/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#050607',
        card: '#0a0c0d',
        panel: '#101314',
        neon: '#5ee8dd',
        sky2: '#38bdf8',
        navy: '#0b2a4a',
        ink: '#f4f7f7',
        muted: '#9aa5a8',
        line: '#232a2c',
      },
      borderRadius: {
        DEFAULT: '3px',
        sm: '4px',
        md: '6px',
        lg: '8px',
        xl: '12px',
      },
      fontFamily: {
        heading: ['"Inter Tight"', '"Noto Sans TC"', 'sans-serif'],
        sans: ['"Noto Sans TC"', '"Inter Tight"', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Noto Sans TC"', 'monospace'],
      },
      boxShadow: {
        neon: '0 0 24px rgba(94,232,221,0.16), 0 0 2px rgba(94,232,221,0.45)',
      },
    },
  },
  plugins: [],
};
