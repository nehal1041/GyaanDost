"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "./lib/supabase";

const I = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
const TABS = [
  ["/", "Ask", <svg key="a" {...I}><path d="M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>],
  ["/study", "Study", <svg key="s" {...I}><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z" /><path d="M4 21.5V4.5" /></svg>],
  ["/progress", "Progress", <svg key="p" {...I}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>],
];

export default function BottomNav() {
  const path = usePathname();
  const [signed, setSigned] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSigned(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSigned(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);
  const show = signed && TABS.some(t => t[0] === path);
  useEffect(() => {
    document.body.classList.toggle("hasnav", show);
    return () => document.body.classList.remove("hasnav");
  }, [show]);
  if (!show) return null;
  return (
    <nav className="bnav" aria-label="Main">
      <div className="in">
        {TABS.map(([href, label, icon]) => (
          <a key={href} href={href} aria-current={path === href ? "page" : undefined}>{icon}{label}</a>
        ))}
      </div>
    </nav>
  );
}
