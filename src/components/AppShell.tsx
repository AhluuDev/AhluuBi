"use client";

import React, { useEffect, useState } from "react";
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
  PanelLeftClose,
  PanelLeftOpen,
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

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, unreadNotifications, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("ahluu_sidebar_collapsed") === "true") {
        setCollapsed(true);
      }
    } catch {
      // ignore storage restrictions
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("ahluu_sidebar_collapsed", String(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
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
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        setSearchResults(await res.json());
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, searchOpen]);

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <PageLoader label="Chargement d'Ahluu Bi..." />
      </div>
    );
  }

  const canAccessCommunity = user.isCommunityManager || user.role === "ADMIN";
  const canAccessClients = user.isClientManager || user.role === "ADMIN";
  const isAdmin = user.role === "ADMIN";

  const mainNav = [
    { href: "/", label: "Accueil", icon: Home, exact: true },
    { href: "/projects", label: "Projets", icon: Folder },
    { href: "/tasks", label: "Tâches", icon: CheckSquare },
    { href: "/teams", label: "Équipes", icon: Users },
    { href: "/messages", label: "Messagerie", icon: MessageSquare },
    { href: "/resources", label: "Ressources", icon: BookOpen },
    { href: "/directory", label: "Annuaire", icon: UserCircle },
  ];

  const extraNav = [
    { href: "/ideas", label: "Boîte à idées", icon: Lightbulb },
    { href: "/hackathons", label: "Hackathons", icon: Trophy },
    { href: "/calendar", label: "Calendrier", icon: Calendar },
  ];

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname?.startsWith(href);

  const renderSidebarContent = (isCompact: boolean) => (
    <div className="flex flex-col h-full">
      <div
        className={`flex items-center pb-5 pt-0.5 ${
          isCompact ? "flex-col gap-3 px-0" : "justify-between gap-2 px-1"
        }`}
      >
        <Link
          href="/"
          title="Ahluu Bi"
          className={`flex items-center gap-2.5 min-w-0 ${isCompact ? "justify-center" : "px-1"}`}
        >
          <AhluuLogo size={isCompact ? 34 : 38} />
          {!isCompact && (
            <div className="min-w-0">
              <p className="brand text-[19px] font-bold leading-[1.1] tracking-[-0.01em] truncate">
                Ahluu Bi
              </p>
              <p className="text-[13px] text-mute truncate">AhluuDev</p>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={toggleCollapsed}
          title={isCompact ? "Déplier la barre latérale" : "Réduire la barre latérale"}
          aria-label={isCompact ? "Déplier la barre latérale" : "Réduire la barre latérale"}
          aria-expanded={!isCompact}
          className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-lg border-2 border-ink bg-bg hover:bg-tint transition-colors flex-none"
        >
          {isCompact ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>

      <nav className="flex flex-col gap-0.5 flex-1 overflow-y-auto pr-0.5">
        {mainNav.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={isCompact ? item.label : undefined}
              aria-label={isCompact ? item.label : undefined}
              className={`brut-nav ${isCompact ? "justify-center !px-0" : ""} ${
                isActive(item.href, item.exact) ? "brut-nav-on" : ""
              }`}
            >
              <Icon size={18} strokeWidth={1.9} className="flex-none" />
              {!isCompact && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}

        {isCompact ? (
          <div className="my-3 mx-2 border-t-2 border-line" />
        ) : (
          <p className="text-[12px] text-mute font-semibold px-3 pt-4 pb-1">Collectif</p>
        )}
        {extraNav.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={isCompact ? item.label : undefined}
              aria-label={isCompact ? item.label : undefined}
              className={`brut-nav ${isCompact ? "justify-center !px-0" : ""} ${
                isActive(item.href) ? "brut-nav-on" : ""
              }`}
            >
              <Icon size={18} strokeWidth={1.9} className="flex-none" />
              {!isCompact && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}

        {(canAccessCommunity || canAccessClients || isAdmin) && (
          <>
            {isCompact ? (
              <div className="my-3 mx-2 border-t-2 border-line" />
            ) : (
              <p className="text-[12px] text-mute font-semibold px-3 pt-4 pb-1">
                Espaces réservés
              </p>
            )}
            {canAccessCommunity && (
              <Link
                href="/community"
                title={isCompact ? "Community Management" : undefined}
                aria-label={isCompact ? "Community Management" : undefined}
                className={`brut-nav ${isCompact ? "justify-center !px-0" : ""} ${
                  isActive("/community") ? "brut-nav-on" : ""
                }`}
              >
                <Megaphone size={18} strokeWidth={1.9} className="flex-none" />
                {!isCompact && <span className="truncate">Community Management</span>}
              </Link>
            )}
            {canAccessClients && (
              <Link
                href="/clients"
                title={isCompact ? "Clients" : undefined}
                aria-label={isCompact ? "Clients" : undefined}
                className={`brut-nav ${isCompact ? "justify-center !px-0" : ""} ${
                  isActive("/clients") ? "brut-nav-on" : ""
                }`}
              >
                <Briefcase size={18} strokeWidth={1.9} className="flex-none" />
                {!isCompact && <span className="truncate">Clients</span>}
              </Link>
            )}
            {isAdmin && (
              <Link
                href="/admin"
                title={isCompact ? "Administration" : undefined}
                aria-label={isCompact ? "Administration" : undefined}
                className={`brut-nav ${isCompact ? "justify-center !px-0" : ""} ${
                  isActive("/admin") ? "brut-nav-on" : ""
                }`}
              >
                <Shield size={18} strokeWidth={1.9} className="flex-none" />
                {!isCompact && <span className="truncate">Administration</span>}
              </Link>
            )}
          </>
        )}
      </nav>

      {/* Bottom user profile strip */}
      <div
        className={`pt-3 mt-3 border-t-2 border-line flex items-center gap-2 ${
          isCompact ? "flex-col justify-center px-0" : "justify-between px-1"
        }`}
      >
        <Link
          href="/profile"
          title={isCompact ? `${user.fullName} (@${user.pseudo})` : undefined}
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
          title="Déconnexion"
          aria-label="Déconnexion"
          className="p-2 rounded-lg hover:bg-tint text-mute hover:text-ink transition-colors"
        >
          <LogOut size={17} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full flex bg-bg">
      {/* Desktop Sidebar — collapsible between 240px and 76px */}
      <aside
        className={`hidden lg:flex flex-none bg-side border-r-2 border-ink py-5 flex-col sticky top-0 h-screen transition-[width,padding] duration-200 ease-out ${
          collapsed ? "w-[76px] px-2" : "w-[240px] px-3.5"
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Mobile top bar */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 bg-white border-b-2 border-ink px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Menu"
            className="p-1.5 rounded-lg border-2 border-ink bg-bg"
          >
            <Menu size={18} />
          </button>
          <Link href="/" className="flex items-center gap-2">
            <AhluuLogo size={28} />
            <span className="brand font-bold text-base">Ahluu Bi</span>
          </Link>
        </div>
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
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[260px] max-w-[82vw] h-full bg-white border-r-2 border-ink p-4 flex flex-col">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-tint"
              aria-label="Fermer le menu"
            >
              <X size={18} />
            </button>
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 pt-14 lg:pt-0">{children}</main>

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
