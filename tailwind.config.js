/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        sd: {
          forest: 'rgb(var(--sd-forest-rgb) / <alpha-value>)',
          'forest-light': 'rgb(var(--sd-forest-light-rgb) / <alpha-value>)',
          'forest-dark': 'rgb(var(--sd-forest-dark-rgb) / <alpha-value>)',
          ivory: 'rgb(var(--sd-ivory-rgb) / <alpha-value>)',
          'ivory-soft': 'rgb(var(--sd-ivory-soft-rgb) / <alpha-value>)',
          surface: 'rgb(var(--sd-surface-rgb) / <alpha-value>)',
          bronze: 'rgb(var(--sd-bronze-rgb) / <alpha-value>)',
          'bronze-light': 'rgb(var(--sd-bronze-light-rgb) / <alpha-value>)',
          'bronze-soft': 'rgb(var(--sd-bronze-soft-rgb) / <alpha-value>)',
          border: 'rgb(var(--sd-border-rgb) / <alpha-value>)',
          ink: 'rgb(var(--sd-ink-rgb) / <alpha-value>)',
          muted: 'rgb(var(--sd-muted-rgb) / <alpha-value>)',
        },
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', 'Georgia', 'serif'],
        sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
