import type { Metadata } from "next";
import { SITE } from "@/site";

export const metadata: Metadata = {
  title: SITE.nom,
  description: SITE.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
