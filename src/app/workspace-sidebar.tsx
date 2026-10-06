"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X, Ellipsis } from "lucide-react";
import { NavigationIcon, type NavigationItem } from "./workspace-navigation";

export default function WorkspaceSidebar({
  brand,
  workspace,
  children,
  items,
  active,
}: {
  brand: React.ReactNode;
  workspace: React.ReactNode;
  children: React.ReactNode;
  items: NavigationItem[];
  active: string;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const favorites = [
    "/",
    "/readings",
    "/shifts",
    "/fleet",
    "/portal",
    "/my-rewards",
    "/settings",
  ];
  const quick = favorites
    .map((href) => items.find((item) => item.href === href))
    .filter((item): item is NavigationItem => !!item)
    .slice(0, 3);
  const showMenu = () => {
    dialog.current?.showModal();
    setOpen(true);
  };
  const closeMenu = () => dialog.current?.close();
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 701px)");
    const resize = () => {
      if (desktop.matches && dialog.current?.open) dialog.current.close();
    };
    desktop.addEventListener("change", resize);
    return () => desktop.removeEventListener("change", resize);
  }, []);
  return (
    <>
      <aside className="workspace-sidebar">
        <div className="sidebar-brand">
          {brand}
          <button
            type="button"
            className="menu-toggle icon-button"
            aria-label="Open navigation"
            aria-expanded={open}
            aria-controls="workspace-navigation"
            onClick={showMenu}
          >
            <Menu size={20} />
          </button>
        </div>
        {workspace}
        <div className="sidebar-navigation">{children}</div>
      </aside>
      <dialog
        ref={dialog}
        id="workspace-navigation"
        className="workspace-menu"
        aria-labelledby="workspace-menu-title"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if ((event.target as Element).closest("a")) closeMenu();
          if (event.target === event.currentTarget) {
            const bounds = event.currentTarget.getBoundingClientRect();
            if (
              event.clientX < bounds.left ||
              event.clientX > bounds.right ||
              event.clientY < bounds.top ||
              event.clientY > bounds.bottom
            )
              closeMenu();
          }
        }}
      >
        <div className="workspace-menu-header">
          <div>
            <span className="eyebrow">YOUR WORKSPACE</span>
            <h2 id="workspace-menu-title">Workspace</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close navigation"
            aria-expanded={open}
            autoFocus
            onClick={closeMenu}
          >
            <X size={20} />
          </button>
        </div>
        <div className="workspace-menu-navigation">{children}</div>
      </dialog>
      <nav className="mobile-dock" aria-label="Quick navigation">
        {quick.map((item) => (
          <Link
            href={item.href}
            key={item.href}
            aria-current={active === item.href ? "page" : undefined}
            className={active === item.href ? "active" : ""}
          >
            <NavigationIcon href={item.href} size={21} />
            <span>{item.label}</span>
          </Link>
        ))}
        <button
          type="button"
          aria-label="More sections"
          aria-expanded={open}
          aria-controls="workspace-navigation"
          className={
            !quick.some((item) => item.href === active) ? "active" : ""
          }
          onClick={showMenu}
        >
          <Ellipsis size={23} />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
