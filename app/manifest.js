export default function manifest() {
  return {
    id: "/",
    name: "GyaanDost - Har Doubt Ka Dost",
    short_name: "GyaanDost",
    description: "Class 8-12 doubt solver in Gujarati, Hindi and English.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f6ff",
    theme_color: "#20278f",
    icons: [
      { src: "/icon.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
