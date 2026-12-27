/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        atlas: {
          bg: '#07140E',
          secondary: '#0C1E16',
          card: '#11281E',
          border: '#1B3B2D',
          gold: '#0FA958',
          'gold-light': '#84E148',
          'gold-dark': '#046A38',
          emerald: '#0FA958',
          'emerald-dark': '#046A38',
          lime: '#84E148',
          text: '#F2FBF6',
          muted: '#84A896',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        arabic: ['Amiri', 'Scheherazade New', 'Traditional Arabic', 'serif'],
        urdu: ['Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'serif'],
      },
      boxShadow: {
        glow: '0 8px 28px rgba(15, 169, 88, 0.22)',
        'glow-emerald': '0 8px 28px rgba(15, 169, 88, 0.28)',
      },
    },
  },
  plugins: [],
};
