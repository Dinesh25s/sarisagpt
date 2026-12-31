import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space-grotesk",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://sarisagpt.amplifyapp.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "SARISAGPT — AI-Native Robotics & Scientific Research Laboratory",
  description:
    "Centralized robotics & scientific laboratory built by Sarisa Sai Dinesh (SARISA Robotics): Multi-model Sarisa Core routing, arXiv/OpenAlex Research Engine, Symbolic Math & Physics, EKF Drone Precision Landing Lab, Sarisa Code, Jarvis Voice & OCR RAG.",
  openGraph: {
    title: "SARISAGPT — Robotics & Scientific Research Laboratory",
    description:
      "Verified open-weight routing, live scholarly discovery, symbolic/numerical physics & EKF simulation, Jarvis voice, OCR RAG, and SarisaBench verification.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased selection:bg-[#22D3EE]/25 selection:text-[#22D3EE]">
        {children}
      </body>
    </html>
  );
}
