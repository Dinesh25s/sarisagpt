"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Folder,
  LogOut,
  MessageSquare,
  Settings,
  Shield,
  AudioLines,
} from "lucide-react";
import "./chat/chat.css";
import { History } from "./chat/History";
import { PanelLeft } from "lucide-react";
const noop = () => {};
import { useState, useEffect } from "react";
import { backend } from "@/lib/client";
import { Brand } from "./Brand";
import { Theme } from "./Theme";
const routes = [
  ["Chat", "/chat", MessageSquare],
  ["Projects", "/projects", Folder],
  ["Knowledge", "/knowledge", BookOpen],
  ["Assist", "/assist", AudioLines],
  ["Settings", "/settings", Settings],
  ["Admin", "/settings/admin", Shield],
] as const;
export function Logout() {
  const [error, setError] = useState(false);
  async function logout() {
    try {
      const result = await backend()?.auth.signOut();
      if (result && !result.error) {
        location.replace("/login");
        return;
      }
    } catch {}
    setError(true);
  }
  return (
    <>
      <button onClick={logout}>
        <LogOut size={17} />
        Sign out
      </button>
      {error && <p role="alert">Sign out failed. Please retry.</p>}
    </>
  );
}
export default function Shell({
  children,
  admin,
}: {
  children: React.ReactNode;
  admin: boolean;
}) {
  const path = usePathname();
  const [collapsed, collapse] = useState(false),
    [drawer, show] = useState(false);
  function toggle() {
    if (matchMedia("(max-width:850px)").matches) show((v) => !v);
    else
      collapse((v) => {
        try {
          localStorage.setItem("panel-hidden", String(!v));
        } catch {}
        return !v;
      });
  }
  useEffect(() => {
    const timer = requestAnimationFrame(() => {
      try {
        collapse(localStorage.getItem("panel-hidden") === "true");
      } catch {}
    });
    const close = () => show(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", key);
    window.addEventListener("close-drawer", close);
    return () => {
      cancelAnimationFrame(timer);
      window.removeEventListener("keydown", key);
      window.removeEventListener("close-drawer", close);
    };
  }, []);
  return (
    <div
      className={
        "workspace" +
        (collapsed ? " collapsed" : "") +
        (drawer ? " drawer-open" : "")
      }
    >
      <button
        className="panel-toggle"
        aria-label="Toggle sidebar"
        aria-keyshortcuts="Control+B Meta+B"
        aria-controls="workspace-panel"
        onClick={toggle}
      >
        <PanelLeft size={19} />
      </button>
      {drawer && (
        <button
          className="shade"
          onClick={() => show(false)}
          aria-label="Close sidebar"
        />
      )}
      <aside id="workspace-panel">
        <Brand />
        <nav aria-label="Workspace">
          {routes.map(([label, href, Icon]) =>
            label === "Admin" && !admin ? null : (
              <Link
                onClick={() => show(false)}
                key={href}
                href={href}
                aria-current={path === href ? "page" : undefined}
                className={path === href ? "active" : ""}
              >
                <Icon size={19} />
                {label}
              </Link>
            ),
          )}
        </nav>
        <div id="chat-history-slot" />
        {path !== "/chat" && (
          <History
            key={path}
            busy={false}
            version={0}
            onProjects={noop}
            onWeb={noop}
            changed={noop}
            open={(t) => location.assign(t ? "/chat?c=" + t.id : "/chat")}
          />
        )}
        <Logout />
      </aside>
      <main className="area">
        <Theme />
        {children}
      </main>
    </div>
  );
}
