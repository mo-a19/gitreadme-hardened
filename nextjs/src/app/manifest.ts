import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "README Writer",
    short_name: "README Writer",
    description:
      "Instantly generate high-quality README files using AI that understands your codebase",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#FFD700",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "48x48",
        type: "image/x-icon",
      },
      {
        src: "/logo.webp",
        sizes: "192x192",
        type: "image/webp",
      },
      {
        src: "/logo_with_bg.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
    categories: ["productivity", "developer tools", "utilities"],
    screenshots: [
      {
        src: "/screenshots/home.jpeg",
        type: "image/jpeg",
        sizes: "1280x720",
        label: "Home Screen of README Writer",
      },
    ],
    shortcuts: [
      {
        name: "Create New README",
        url: "/",
        description: "Generate a new README",
      },
      {
        name: "Dashboard",
        url: "/dashboard",
        description: "View your generated READMEs",
      },
      {
        name: "About",
        url: "/about",
        description: "Learn more about README Writer",
      },
      {
        name: "Sign Up",
        url: "/signup",
        description: "Create an account",
      },
    ],
  };
}
