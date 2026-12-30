import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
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
  title: "SARISAGPT — Open-Source Robotics AI, Tool Calling, Jarvis Voice & OCR RAG",
  description:
    "RoboGPT-class open-source robotics copilot built by Sarisa Sai Dinesh (SARISA Robotics) for AWS Amplify & WebGPU: real-time UAV/ROS 2 tool calling, customizable Jarvis voice, PDF/diagram OCR RAG, and 191+ verified robotics stacks.",
  openGraph: {
    title: "SARISAGPT — Open-Source Robotics Copilot",
    description:
      "Real-time robotics tool calling, customizable Jarvis voice studio, client-private OCR RAG, and SARISA UAV / RoboAtlas engineering intelligence.",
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
