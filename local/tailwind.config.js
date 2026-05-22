/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Custom palette tuned for a dark, professional ops tool.
        ink: {
          950: '#0a0c10',
          900: '#0f1218',
          800: '#161a23',
          700: '#1f2430',
          600: '#2b3140',
          500: '#3a4256',
          400: '#5a6478',
          300: '#8a93a8',
          200: '#bac1d2',
          100: '#e3e6ef',
        },
        accent: {
          500: '#5b8def',
          400: '#7aa2f4',
          600: '#3f72d8',
        },
        success: '#3ecf8e',
        warning: '#f0a23e',
        danger: '#e35b6b',
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(91, 141, 239, 0.4), 0 8px 32px -8px rgba(91, 141, 239, 0.3)',
        tile: '0 1px 0 rgba(255,255,255,0.03) inset, 0 8px 24px -8px rgba(0,0,0,0.5)',
      },
    },
  },
  plugins: [],
};
