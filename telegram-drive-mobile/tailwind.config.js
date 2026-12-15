/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./App.js', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        brand: {
          400: '#33FF85',
          500: '#00FF66',
          600: '#00CC52',
          700: '#00993D',
        },
      },
    },
  },
  plugins: [],
};
