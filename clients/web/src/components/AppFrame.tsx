import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link } from "@tanstack/react-router";
import { ChevronDown, House, LogOut, Menu, Settings } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSession, type Me } from "../lib/session";
import { HomeClock } from "./HomeClock";
import { UtcBanner } from "./UtcBanner";

const navLink =
  "flex items-center gap-2 rounded-md px-3 py-2 hover:bg-sunk aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold";

/** Every signed-in page: the home and its clock, who is signed in, and the way around. */
export function AppFrame({ me, children }: { me: Me; children: ReactNode }) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
      >
        {t("frame.skipToContent")}
      </a>

      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-surface px-4 py-2">
        <button
          type="button"
          className="flex items-center gap-1.5 rounded-md border border-control-border px-3 py-1.5 wide:hidden"
          aria-expanded={menuOpen}
          aria-controls="app-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Menu aria-hidden className="size-5" />
          {t("frame.menu")}
        </button>
        <p className="flex items-baseline gap-2 text-lg">
          <span className="font-semibold">{t("app.name")}</span>
          <span aria-hidden className="text-text-muted">
            ·
          </span>
          <span>{me.careHome.name}</span>
        </p>
        <div className="ml-auto flex items-center gap-4">
          <HomeClock timeZoneId={me.careHome.timeZoneId} />
          <UserMenu me={me} />
        </div>
      </header>

      <UtcBanner timeZoneId={me.careHome.timeZoneId} />

      <div className="flex flex-1 flex-col wide:flex-row">
        <nav
          id="app-navigation"
          aria-label={t("frame.navigation")}
          className={`${menuOpen ? "block" : "hidden"} border-b border-border bg-surface p-2 wide:block wide:w-56 wide:border-r wide:border-b-0`}
        >
          <ul className="space-y-1">
            <li>
              <Link to="/" className={navLink} onClick={closeMenu}>
                <House aria-hidden className="size-5" />
                {t("frame.home")}
              </Link>
            </li>
            <li>
              <Link to="/settings" className={navLink} onClick={closeMenu}>
                <Settings aria-hidden className="size-5" />
                {t("frame.settings")}
              </Link>
            </li>
          </ul>
        </nav>
        <main id="main" tabIndex={-1} className="flex-1 p-4 wide:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}

function UserMenu({ me }: { me: Me }) {
  const { t } = useTranslation();
  const { signOut } = useSession();
  const name = `${me.firstName} ${me.lastName}`;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex items-center gap-1.5 rounded-md px-2 py-1.5 hover:bg-sunk">
        <span>{name}</span>
        <span className="text-sm text-text-muted">{me.role}</span>
        <ChevronDown aria-hidden className="size-4" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="min-w-48 rounded-md border border-border bg-surface p-1 text-text shadow-lg"
        >
          <DropdownMenu.Label className="px-3 py-2">
            <span className="block font-semibold">{name}</span>
            <span className="block text-sm text-text-muted">{me.role}</span>
          </DropdownMenu.Label>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item
            onSelect={() => void signOut()}
            className="flex cursor-default items-center gap-2 rounded-md px-3 py-2 data-highlighted:bg-accent-soft"
          >
            <LogOut aria-hidden className="size-4" />
            {t("frame.signOut")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
