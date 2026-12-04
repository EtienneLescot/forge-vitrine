import type { Metadata } from "next";
import { SITE } from "@/site";
import "../../design/tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: `${SITE.nom} : atelier de réparation de vélos à Nancy`,
  description: SITE.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
