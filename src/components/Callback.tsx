"use client";
import { useEffect } from "react";
import { backend } from "@/lib/client";
export default function Callback() {
  useEffect(() => {
    async function finish() {
      const result = await backend()?.auth.getSession();
      if (!result?.data.session) location.replace("/login?error=callback");
      else if (location.pathname === "/") location.replace("/chat");
    }
    finish().catch(() => location.replace("/login?error=callback"));
  }, []);
  return (
    <main className="center" role="status">
      Completing sign-in…
    </main>
  );
}
