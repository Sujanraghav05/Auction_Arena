/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        kpl: {
          navy: "#050d36",
          deep: "#06124a",
          blue: "#0b2a8f",
          gold: "#f6c33a",
          gold2: "#ffe38a",
          red: "#c8102e",
        },
      },
      fontFamily: {
        display: ["Oswald", "Impact", "Arial Narrow", "sans-serif"],
      },
    },
  },
  plugins: [],
};
