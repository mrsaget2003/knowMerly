import type { Metadata } from "next";
import localFont from "next/font/local";
import { Acces } from "./_landing/Acces";
import { Ambiance } from "./_landing/Ambiance";
import { bootScript } from "./_landing/boot";
import { Footer } from "./_landing/Footer";
import { Header } from "./_landing/Header";
import { siteUrl } from "./site";
import "./globals.css";

const fraunces = localFont({
  src: "./fonts/Fraunces-Variable.woff2",
  variable: "--font-title",
  weight: "100 900",
});
const generalSans = localFont({
  src: "./fonts/GeneralSans-Variable.woff2",
  variable: "--font-body",
  weight: "200 700",
});

const title = "Merly, une confidente IA sur WhatsApp";
const description = "Mieux comprendre, se sentir écouté. Merly vous écoute, retrouve vos livres et vous rappelle ce qui compte. Pilote privé.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: title, template: "%s | Merly" },
  description,
  openGraph: { siteName: "Merly", locale: "fr_FR", type: "website" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className={`${fraunces.variable} ${generalSans.variable}`} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>
        <a href="#contenu" className="passer">
          Aller au contenu
        </a>
        <Header />
        <main id="contenu">{children}</main>
        <Footer />
        <Acces />
        <Ambiance />
      </body>
    </html>
  );
}
