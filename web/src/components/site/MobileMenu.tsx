"use client";

import { useState } from "react";

interface MobileMenuProps {
  links: readonly { href: string; label: string }[];
}

/** Menú de la portada en pantallas pequeñas, donde la lista de enlaces se oculta. */
export function MobileMenu({ links }: MobileMenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative md:hidden">
      <button
        type="button"
        aria-label={open ? "Cerrar menú" : "Abrir menú"}
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpen((v) => !v)}
        className="rounded-md p-2 text-pencil transition-colors hover:text-paper"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      {open && (
        <ul id="mobile-menu" className="absolute right-0 top-full mt-2 w-48 rounded-md border border-line bg-ink-deep p-1 shadow-xl">
          {links.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                onClick={() => setOpen(false)}
                className="block rounded px-3 py-2 text-sm text-pencil hover:bg-ink-soft hover:text-paper"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
