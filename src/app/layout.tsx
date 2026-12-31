import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import "./globals.css";
import "./lab.css";
import "./study.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://sarisagpt.amplify.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Sarisa — AI-Native Robotics & Scientific Research Laboratory",
  description:
    "Centralized robotics & scientific laboratory built by Sarisa Sai Dinesh (SARISA Robotics): Multi-model Sarisa Core routing, arXiv/OpenAlex Research Engine, Symbolic Math & Physics, EKF Drone Precision Landing Lab, Sarisa Code, Sarisa voice & OCR RAG.",
  openGraph: {
    title: "Sarisa — Robotics & Scientific Research Laboratory",
    description:
      "Verified open-weight routing, live scholarly discovery, symbolic/numerical physics & EKF simulation, Sarisa voice, OCR RAG, and SarisaBench verification.",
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
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased selection:bg-[#22D3EE]/25 selection:text-[#22D3EE]">
        {children}
      </body>
    </html>
  );
}
