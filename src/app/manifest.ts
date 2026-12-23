import type { MetadataRoute } from "next";

/** Permite "Adicionar ao ecrã principal": abre como uma app, sem loja. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Gimbrinhas", short_name: "Gimbrinhas", description: "Faturas, dívidas e preços do restaurante.", lang: "pt-PT",
    start_url: "/hoje", display: "standalone", background_color: "#1b3c1d", theme_color: "#1b3c1d",
    icons: [192, 512].flatMap((s) => (["any", "maskable"] as const).map((purpose) => ({ src: `/marca/icone-${s}.png`, sizes: `${s}x${s}`, type: "image/png", purpose }))),
  };
}
