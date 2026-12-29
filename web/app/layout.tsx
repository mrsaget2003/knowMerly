import type { Metadata } from "next";
import localFont from "next/font/local";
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

export const metadata: Metadata = {
  title: "Merly",
  description: "Mieux comprendre, se sentir écouté.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className={`${fraunces.variable} ${generalSans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
