/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        surface: {
          950: '#09090b',
          900: '#111115',
          800: '#18181f',
          700: '#272732',
        },
        brand: {
          pink: '#fe2c55',
          cyan: '#25f4ee',
        },
      },
    },
  },
  plugins: [],
};
