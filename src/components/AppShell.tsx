"use client";

import React, { useEffect, useLayoutEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  Folder,
  CheckSquare,
  Users,
  MessageSquare,
  BookOpen,
  UserCircle,
  Megaphone,
  Briefcase,
  Lightbulb,
  Trophy,
  Calendar,
  Shield,
  LogOut,
  Menu,
  X,
  Search,
  Bell,
  ChevronLeft,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import { AhluuLogo, Avatar, Modal, PageLoader } from "./Brand";

interface SearchResults {
  projects: { id: string; name: string; category: string }[];
  tasks: { id: string; title: string; project?: { id: string; name: string } | null }[];
  members: { id: string; fullName: string; pseudo: string; avatarColor: string }[];
  resources: { id: string; title: string; type: string; category: string }[];
  messages: { id: string; content: string; channel: { id: string; name: string }; author: { fullName: string } }[];
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

// Persist collapsed state across AppShell remounts during page navigation (zero flash / replay)
let cachedSidebarCollapsed: boolean | null = null;

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, guestProjectClosed, guestProjectName, unreadNotifications, navBadges, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => cachedSidebarCollapsed ?? false);
  const [animateWidth, setAnimateWidth] = useState(false);
  const [hoveredTip, setHoveredTip] = useState<{ label: string; top: number; visible: boolean; animateTop: boolean }>({
    label: "",
    top: 0,
    visible: false,
    animateTop: false,
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const asideRef = React.useRef<HTMLElement | null>(null);

  useIsomorphicLayoutEffect(() => {
    if (cachedSidebarCollapsed !== null) return;
    try {
      const saved = window.localStorage.getItem("ahluu_sidebar_collapsed") === "true";
      cachedSidebarCollapsed = saved;
      if (saved) setCollapsed(true);
    } catch {
      cachedSidebarCollapsed = false;
    }
  }, []);

  function toggleCollapsed() {
    hideTip();
    setAnimateWidth(true);
    setCollapsed((prev) => {
      const next = !prev;
      cachedSidebarCollapsed = next;
      try {
        window.localStorage.setItem("ahluu_sidebar_collapsed", String(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }

  function showTipAt(el: HTMLElement, label: string, isCompact: boolean) {
    if (!isCompact || !asideRef.current) return;
    const itemRect = el.getBoundingClientRect();
    const asideRect = asideRef.current.getBoundingClientRect();
    const nextTop = itemRect.top - asideRect.top + itemRect.height / 2;
    setHoveredTip((prev) => ({
      label,
      top: nextTop,
      visible: true,
      animateTop: prev.visible,
    }));
  }

  function showTip(e: React.MouseEvent<HTMLElement>, label: string, isCompact: boolean) {
    showTipAt(e.currentTarget, label, isCompact);
  }

  function hideTip() {
    setHoveredTip((prev) =>
      prev.visible ? { ...prev, visible: false, animateTop: false } : prev
    );
  }

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          setSearchResults(await res.json());
        }
      } catch {
        // ignore aborted search requests
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchOpen]);

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <PageLoader label="Chargement d'Ahluu Bi..." />
      </div>
    );
  }

  const isExternal = user.role === "EXTERNE";

  if (isExternal && guestProjectClosed) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center p-4">
        <div className="brut-card w-full max-w-[460px] p-7 text-center space-y-4">
          <div className="flex justify-center">
            <AhluuLogo size={44} />
          </div>
          <h1 className="text-xl font-bold">Accès clôturé</h1>
          <p className="text-sm text-mute">
            {guestProjectName
              ? `Le projet « ${guestProjectName} » est clôturé. Votre accès collaborateur externe est désormais fermé.`
              : "Le projet associé à votre invitation est clôturé ou introuvable. Votre accès externe est fermé."}
          </p>
          <div className="pt-2">
            <button type="button" onClick={logout} className="brut-btn">
              <LogOut size={16} /> Se déconnecter
            </button>
          </div>
        </div>
      </div>
    );
  }

  const canAccessCommunity = !isExternal && (user.isCommunityManager || user.role === "ADMIN");
  const canAccessClients = !isExternal && (user.isClientManager || user.role === "ADMIN");
  const isAdmin = !isExternal && user.role === "ADMIN";

  const mainNav = isExternal
    ? user.guestProjectId
      ? [{ href: `/projects/${user.guestProjectId}`, label: "Projet", icon: Folder, exact: true }]
      : []
    : [
        { href: "/", label: "Accueil", icon: Home, exact: true },
        { href: "/projects", label: "Projets", icon: Folder },
        { href: "/tasks", label: "Tâches", icon: CheckSquare },
        { href: "/teams", label: "Équipes", icon: Users },
        { href: "/messages", label: "Messagerie", icon: MessageSquare },
        { href: "/resources", label: "Ressources", icon: BookOpen },
        { href: "/directory", label: "Annuaire", icon: UserCircle },
      ];

  const extraNav = isExternal
    ? []
    : [
        { href: "/ideas", label: "Boîte à idées", icon: Lightbulb },
        { href: "/hackathons", label: "Hackathons", icon: Trophy },
        { href: "/calendar", label: "Calendrier", icon: Calendar },
      ];

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname?.startsWith(href);

  const hasAnyNavBadge = Object.values(navBadges).some(Boolean);

  const renderNavItem = (
    href: string,
    label: string,
    Icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>,
    isCompact: boolean,
    exact?: boolean
  ) => {
    const showDot = Boolean(navBadges[href]);
    return (
      <Link
        key={href}
        href={href}
        aria-label={isCompact ? (showDot ? `${label} (nouveauté)` : label) : undefined}
        onMouseEnter={(e) => showTip(e, label, isCompact)}
        onFocus={(e) => showTipAt(e.currentTarget, label, isCompact)}
        onBlur={hideTip}
        className={`brut-nav relative ${
          isCompact
            ? "w-[42px] h-[42px] mx-auto justify-center !p-0 transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out hover:scale-[1.06]"
            : ""
        } ${isActive(href, exact) ? "brut-nav-on" : ""}`}
      >
        <Icon size={18} strokeWidth={1.9} className="flex-none" />
        {!isCompact && <span className="truncate flex-1">{label}</span>}
        {showDot && (
          <span
            aria-hidden="true"
            title="Nouveau"
            className={
              isCompact
                ? "absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-hi border-2 border-white"
                : "w-2.5 h-2.5 rounded-full bg-hi border border-ink/20 shrink-0"
            }
          />
        )}
      </Link>
    );
  };

  const renderSidebarContent = (isCompact: boolean) => (
    <div className="flex flex-col h-full">
      <Link
        href="/"
        aria-label="Ahluu Bi"
        onMouseEnter={(e) => showTip(e, "Ahluu Bi", isCompact)}
        onMouseLeave={hideTip}
        className={`flex items-center gap-2.5 pb-5 pt-0.5 ${
          isCompact ? "justify-center px-0" : "px-2"
        }`}
      >
        <AhluuLogo size={36} />
        {!isCompact && (
          <div className="min-w-0">
            <p className="brand text-[19px] font-bold leading-[1.1] tracking-[-0.01em] truncate">
              Ahluu Bi
            </p>
            <p className="text-[13px] text-mute truncate">AhluuDev</p>
          </div>
        )}
      </Link>

      <nav
        onScroll={hideTip}
        onMouseLeave={hideTip}
        className="flex flex-col gap-1 flex-1 overflow-y-auto no-scrollbar py-0.5"
      >
        {mainNav.map((item) =>
          renderNavItem(item.href, item.label, item.icon, isCompact, item.exact)
        )}

        {extraNav.length > 0 && (
          <>
            {isCompact ? (
              <div className="my-2.5 mx-2 border-t-2 border-line" />
            ) : (
              <p className="text-[12px] text-mute font-semibold px-3 pt-4 pb-1">Collectif</p>
            )}
            {extraNav.map((item) => renderNavItem(item.href, item.label, item.icon, isCompact))}
          </>
        )}

        {(canAccessCommunity || canAccessClients || isAdmin) && (
          <>
            {isCompact ? (
              <div className="my-2.5 mx-2 border-t-2 border-line" />
            ) : (
              <p className="text-[12px] text-mute font-semibold px-3 pt-4 pb-1">
                Espaces réservés
              </p>
            )}
            {canAccessCommunity &&
              renderNavItem("/community", "Community Management", Megaphone, isCompact)}
            {canAccessClients && renderNavItem("/clients", "Clients", Briefcase, isCompact)}
            {isAdmin && renderNavItem("/admin", "Administration", Shield, isCompact)}
          </>
        )}
      </nav>

      {/* Notifications shortcut in sidebar (always visible on desktop & drawer) */}
      {!isExternal && (
        <div className="pt-2 mt-2 border-t-2 border-line">
          <Link
            href="/notifications"
            aria-label={
              isCompact
                ? unreadNotifications > 0
                  ? `Notifications (${unreadNotifications})`
                  : "Notifications"
                : undefined
            }
            onMouseEnter={(e) =>
              showTip(
                e,
                unreadNotifications > 0
                  ? `Notifications (${unreadNotifications})`
                  : "Notifications",
                isCompact
              )
            }
            onFocus={(e) =>
              showTipAt(
                e.currentTarget,
                unreadNotifications > 0
                  ? `Notifications (${unreadNotifications})`
                  : "Notifications",
                isCompact
              )
            }
            onBlur={hideTip}
            className={`brut-nav relative ${
              isCompact
                ? "w-[42px] h-[42px] mx-auto justify-center !p-0 transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out hover:scale-[1.06]"
                : ""
            } ${isActive("/notifications") ? "brut-nav-on" : ""}`}
          >
            <Bell size={18} strokeWidth={1.9} className="flex-none" />
            {!isCompact && <span className="truncate flex-1">Notifications</span>}
            {unreadNotifications > 0 && (
              <span
                className={
                  isCompact
                    ? "absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-hi text-white text-[10px] font-bold flex items-center justify-center border-2 border-white"
                    : "min-w-[20px] h-5 px-1.5 rounded-full bg-hi text-white text-[11px] font-bold flex items-center justify-center shrink-0"
                }
              >
                {unreadNotifications > 99 ? "99+" : unreadNotifications}
              </span>
            )}
          </Link>
        </div>
      )}

      {/* Bottom user profile strip */}
      <div
        className={`pt-3 mt-3 border-t-2 border-line flex items-center gap-2 ${
          isCompact ? "flex-col justify-center px-0" : "justify-between px-1"
        }`}
      >
        <Link
          href="/profile"
          aria-label="Mon profil"
          onMouseEnter={(e) => showTip(e, `${user.fullName} (@${user.pseudo})`, isCompact)}
          onMouseLeave={hideTip}
          className={`flex items-center gap-2.5 min-w-0 hover:opacity-80 ${
            isCompact ? "justify-center" : ""
          }`}
        >
          <Avatar name={user.fullName} color={user.avatarColor} url={user.avatarUrl} size={32} />
          {!isCompact && (
            <div className="min-w-0">
              <p className="font-bold text-[13px] truncate">{user.fullName}</p>
              <p className="text-[12px] text-mute truncate">@{user.pseudo}</p>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={logout}
          aria-label="Déconnexion"
          onMouseEnter={(e) => showTip(e, "Déconnexion", isCompact)}
          onMouseLeave={hideTip}
          className="p-2 rounded-lg hover:bg-tint text-mute hover:text-ink transition-colors"
        >
          <LogOut size={17} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full flex bg-bg">
      {/* Desktop Sidebar — collapsible between 240px and 72px with smooth gliding tooltip */}
      <aside
        ref={asideRef}
        onMouseLeave={hideTip}
        className={`hidden lg:flex flex-none bg-side border-r-2 border-ink px-3 py-5 flex-col sticky top-0 h-screen ${
          animateWidth ? "transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]" : ""
        } ${collapsed ? "w-[72px]" : "w-[240px]"}`}
      >
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Déplier la barre latérale" : "Réduire la barre latérale"}
          aria-expanded={!collapsed}
          className="absolute -right-[13px] top-7 z-30 inline-flex items-center justify-center w-[26px] h-[26px] rounded-full border-2 border-ink bg-white hover:bg-yel shadow-brut-sm transition-colors"
        >
          <ChevronLeft
            size={14}
            strokeWidth={2.5}
            className={`${
              animateWidth ? "transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]" : ""
            } ${collapsed ? "rotate-180" : ""}`}
          />
        </button>
        {renderSidebarContent(collapsed)}

        {/* Smooth gliding unclipped tooltip floating outside scrollable nav */}
        {collapsed && hoveredTip.label && (
          <div
            role="tooltip"
            style={{
              top: hoveredTip.top,
              transitionProperty: hoveredTip.animateTop ? "top, opacity, transform" : "opacity, transform",
              transitionDuration: "160ms",
              transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
            }}
            className={`pointer-events-none absolute left-[76px] -translate-y-1/2 z-50 whitespace-nowrap bg-ink text-[#FFF8F0] text-xs font-bold px-2.5 py-1.5 rounded-lg border-2 border-ink shadow-brut-sm ${
              hoveredTip.visible ? "opacity-100 translate-x-0" : "opacity-0 -translate-x-1.5"
            }`}
          >
            {hoveredTip.label}
          </div>
        )}
      </aside>

      {/* Mobile top bar */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 bg-white border-b-2 border-ink px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Menu"
            className="relative p-1.5 rounded-lg border-2 border-ink bg-bg"
          >
            <Menu size={18} />
            {hasAnyNavBadge && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-hi border-2 border-white"
              />
            )}
          </button>
          <Link href="/" className="flex items-center gap-2">
            <AhluuLogo size={28} />
            <span className="brand font-bold text-base">Ahluu Bi</span>
          </Link>
        </div>
        {!isExternal && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Rechercher"
              className="p-2 rounded-lg border-2 border-ink bg-white"
            >
              <Search size={16} />
            </button>
            <Link
              href="/notifications"
              aria-label="Notifications"
              className="relative p-2 rounded-lg border-2 border-ink bg-white"
            >
              <Bell size={16} />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-hi text-white text-[10px] font-bold flex items-center justify-center border border-ink">
                  {unreadNotifications > 9 ? "9+" : unreadNotifications}
                </span>
              )}
            </Link>
          </div>
        )}
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-ink/40 drawer-backdrop"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[260px] max-w-[82vw] h-full bg-white border-r-2 border-ink p-4 flex flex-col drawer-panel">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-tint transition-colors"
              aria-label="Fermer le menu"
            >
              <X size={18} />
            </button>
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 pt-14 lg:pt-0">
        <div key={pathname} className="page-enter">
          {children}
        </div>
      </main>

      {/* Global Search Modal (Ctrl/Cmd + K) */}
      <Modal
        open={searchOpen}
        onClose={() => {
          setSearchOpen(false);
          setSearchQuery("");
        }}
        title="Recherche rapide"
        subtitle="Projets, tâches, membres, ressources et messages (Ctrl+K)"
        maxWidth={560}
      >
        <div className="relative">
          <Search size={17} className="absolute left-3.5 top-3.5 text-mute" />
          <input
            autoFocus
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher un membre, un projet, une ressource..."
            className="brut-field !pl-10"
          />
        </div>

        <div className="mt-4 space-y-4 max-h-[380px] overflow-y-auto">
          {searchQuery.trim().length < 2 && (
            <p className="text-sm text-mute py-4 text-center">
              Tapez au moins 2 caractères pour lancer la recherche.
            </p>
          )}
          {searchResults && (
            <>
              {searchResults.projects.length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase text-mute mb-1.5">Projets</p>
                  {searchResults.projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        router.push(`/projects/${p.id}`);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-tint font-semibold flex items-center justify-between"
                    >
                      <span>{p.name}</span>
                      <span className="text-xs text-mute">{p.category}</span>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.tasks.length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase text-mute mb-1.5">Tâches</p>
                  {searchResults.tasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        router.push(t.project ? `/projects/${t.project.id}` : "/tasks");
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-tint flex items-center justify-between"
                    >
                      <span className="font-semibold">{t.title}</span>
                      <span className="text-xs text-mute">{t.project?.name}</span>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.members.length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase text-mute mb-1.5">Membres</p>
                  {searchResults.members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        router.push(`/directory?q=${encodeURIComponent(m.pseudo)}`);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-tint flex items-center gap-2.5"
                    >
                      <Avatar name={m.fullName} color={m.avatarColor} size={24} />
                      <span className="font-semibold">{m.fullName}</span>
                      <span className="text-xs text-mute">@{m.pseudo}</span>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.resources.length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase text-mute mb-1.5">Ressources</p>
                  {searchResults.resources.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        router.push(`/resources?q=${encodeURIComponent(r.title)}`);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-tint flex items-center justify-between"
                    >
                      <span className="font-semibold">{r.title}</span>
                      <span className="text-xs text-mute">{r.category}</span>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.messages.length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase text-mute mb-1.5">Messages</p>
                  {searchResults.messages.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        router.push(`/messages?channel=${m.channel.id}`);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-tint"
                    >
                      <p className="text-xs font-bold text-acc">#{m.channel.name} · {m.author.fullName}</p>
                      <p className="text-sm truncate">{m.content}</p>
                    </button>
                  ))}
                </div>
              )}
              {searchResults.projects.length === 0 &&
                searchResults.tasks.length === 0 &&
                searchResults.members.length === 0 &&
                searchResults.resources.length === 0 &&
                searchResults.messages.length === 0 && (
                  <p className="text-sm text-mute py-6 text-center">Aucun résultat trouvé.</p>
                )}
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
