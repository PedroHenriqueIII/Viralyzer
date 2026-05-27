import type { Config } from "tailwindcss"

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#111111",
        sidebar: "#161616",
        panel: "#1a1a1a",
        surface: "#202020",
        muted: "#888888",
        hint: "#444444",
        line: "rgba(138, 95, 208, 0.2)",
        primary: "#8A5FD0",
        secondary: "#E43E89",
        orange: "#F97316",
      },
      boxShadow: {
        soft: "0 18px 45px rgba(0, 0, 0, 0.22)",
        glow: "0 24px 80px rgba(138, 95, 208, 0.24)",
      },
    },
  },
  plugins: [],
}

export default config
