/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#07070a',
        card: '#101014',
        neon: '#00f2ff',
        ink: '#f4f4f6',
        muted: '#a1a1aa',
        line: '#26262b',
      },
      borderRadius: {
        DEFAULT: '4px',
        sm: '4px',
        md: '4px',
        lg: '4px',
        xl: '4px',
      },
      fontFamily: {
        heading: ['"Inter Tight"', '"Noto Sans TC"', 'sans-serif'],
        sans: ['"Noto Sans TC"', '"Inter Tight"', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Noto Sans TC"', 'monospace'],
      },
      boxShadow: {
        neon: '0 0 24px rgba(0,242,255,0.18), 0 0 2px rgba(0,242,255,0.5)',
      },
    },
  },
  plugins: [],
};
