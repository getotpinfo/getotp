import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { brand: '#f92b46', navy: '#0f2347', ink: '#0e1b3d', canvas: '#f6f8fc' },
      boxShadow: { soft: '0 2px 8px rgba(15,23,42,.07)' },
    },
  },
  plugins: [],
};
export default config;
