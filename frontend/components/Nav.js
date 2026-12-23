"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const [loggedIn, setLoggedIn] = useState(false);
  useEffect(() => {
    setLoggedIn(Boolean(localStorage.getItem("admin_token")));
  }, [pathname]);

  const link = (href, label) => (
    <Link
      href={href}
      className={`rounded-lg px-3 py-2 text-sm font-medium ${
        pathname === href ? "bg-teal-600 text-white" : "text-slate-700 hover:bg-slate-100"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3">
        <Link href="/" className="mr-3 text-lg font-bold text-teal-700">
          🩺 AI Doctor Clinic
        </Link>
        {link("/dashboard", "Dashboard")}
        {link("/tracker", "Patient Tracker")}
        {link("/consult", "3D AI Doctor Consult")}
        <span className="ml-auto" />
        {loggedIn ? (
          <button
            className="rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
            onClick={() => {
              localStorage.removeItem("admin_token");
              setLoggedIn(false);
              router.push("/login");
            }}
          >
            Logout
          </button>
        ) : (
          link("/login", "Doctor Login")
        )}
      </div>
    </header>
  );
}
