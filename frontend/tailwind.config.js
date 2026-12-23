/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        navy: {
          50: '#f0f4f9',
          100: '#dce5f2',
          200: '#b9cae5',
          300: '#8ba6d2',
          400: '#5b7fbd',
          500: '#395ea3',
          600: '#274787',
          700: '#1f386c',
          800: '#1a2f58',
          900: '#132446',
          950: '#0b162d',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 16px rgba(15, 23, 42, 0.04)',
        elevated: '0 10px 30px -10px rgba(19, 36, 70, 0.18)',
      },
    },
  },
  plugins: [],
};
