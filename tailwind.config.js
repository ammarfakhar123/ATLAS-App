/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        atlas: {
          bg: '#07111F',
          secondary: '#0C1A2E',
          card: '#11233D',
          border: '#1D3759',
          gold: '#2596FF',
          'gold-light': '#7DD3FC',
          'gold-dark': '#0284C7',
          emerald: '#2596FF',
          'emerald-dark': '#0284C7',
          lime: '#7DD3FC',
          text: '#F2F8FF',
          muted: '#8DA9C4',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        arabic: ['Amiri', 'Scheherazade New', 'Traditional Arabic', 'serif'],
        urdu: ['Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'serif'],
      },
      boxShadow: {
        glow: '0 8px 28px rgba(37, 150, 255, 0.24)',
        'glow-emerald': '0 8px 28px rgba(37, 150, 255, 0.28)',
      },
    },
  },
  plugins: [],
};
