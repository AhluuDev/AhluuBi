import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#14120F",
        mute: "#5C554C",
        line: "#E6DACB",
        bg: "#FFF7F0",
        side: "#FFFFFF",
        pan: "#FFFFFF",
        acc: "#2A52F0",
        tint: "#FFE9D2",
        dev: "#2F5BFF",
        "dev-soft": "#DDE5FF",
        av: "#FF6A1A",
        "av-soft": "#FFDFC7",
        hi: "#C2104F",
        yel: "#FFC93C",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        display: ["var(--font-space-grotesk)", "Space Grotesk", "Inter", "sans-serif"],
      },
      boxShadow: {
        "brut-sm": "2px 2px 0 #14120F",
        brut: "3px 3px 0 #14120F",
        "brut-lg": "4px 4px 0 #14120F",
        "brut-xl": "6px 6px 0 #14120F",
      },
    },
  },
  plugins: [],
};

export default config;
