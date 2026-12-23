import type { Metadata, Viewport } from "next";
import { Jost, Kalnia } from "next/font/google";
import "./globals.css";

const jost = Jost({ variable: "--font-jost", subsets: ["latin", "latin-ext"] });
const kalnia = Kalnia({ variable: "--font-kalnia", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: { default: "Gimbrinhas", template: "%s · Gimbrinhas" },
  description: "Fotografa a fatura. A app diz-te quanto gastas, o que deves e que preços subiram.",
  appleWebApp: { title: "Gimbrinhas", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#1b3c1d" }, { media: "(prefers-color-scheme: dark)", color: "#11271a" }] };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-PT" className={`${jost.variable} ${kalnia.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
