import "./globals.css";
export const metadata = {
  title: "Sarisa GPT",
  description: "Your AI workspace for conversations, projects and knowledge.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{document.documentElement.dataset.theme=localStorage.getItem('theme')||'';document.documentElement.dataset.motion=localStorage.getItem('motion')||''}catch{}",
          }}
        />
        {children}
      </body>
    </html>
  );
}
