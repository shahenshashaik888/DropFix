/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          bg: '#0B1220',
          sidebar: '#101A2C',
          card: '#17243A',
          hover: '#1E2F4A',
          border: '#24344F',
        },
        brand: {
          green: '#22C55E',
          light: '#86EFAC',
          yellow: '#FACC15',
          danger: '#EF4444',
        },
        ink: {
          primary: '#F8FAFC',
          secondary: '#94A3B8',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        card: '0 4px 24px -8px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
};
