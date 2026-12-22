import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { en } from "@/messages/en";
import "./globals.css";

// next/font downloads Inter at build time and serves it from our own site,
// so the browser never calls Google and the text does not jump when it loads.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: en.appName, template: `%s · ${en.appName}` },
  description: en.tagline,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
