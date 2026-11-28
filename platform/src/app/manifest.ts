import type { MetadataRoute } from "next";

// Platform-wide PWA identity — "Ambassadors Tournaments", not any single
// tournament's branding. Individual tournaments keep their own identity
// within the app (name, colours on their own pages); this manifest is
// what the OS shows for the installed app itself, so it stays
// Ambassadors-branded rather than named after whichever tournament is
// running this month. Reuses the club's existing logo-app.png (resized
// into src/app's icon files) rather than a new asset — see AGENTS.md's
// "Icons" note for the source image's real resolution.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ambassadors Tournaments",
    short_name: "Ambassadors",
    description: "Tournament registration, fixtures, results and news from Ambassadors Football.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#274296",
    theme_color: "#274296",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
