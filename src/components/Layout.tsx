import type { ReactNode } from "react";
import {
  Home,
  History,
  ClipboardList,
  FileText,
  Settings,
  LogOut,
  ShieldCheck,
  Plus,
} from "lucide-react";
import type { User } from "../types.ts";

export type NavTab = "home" | "history" | "record" | "report" | "admin";

interface LayoutProps {
  user: User;
  petName: string;
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  onNewSeizure: () => void;
  onLogout: () => void;
  children: ReactNode;
}

export function Layout({ user, petName, activeTab, onChangeTab, onNewSeizure, onLogout, children }: LayoutProps) {
  const navItems: Array<{ id: NavTab; label: string; icon: typeof Home; adminOnly?: boolean }> = [
    { id: "home", label: "Início", icon: Home },
    { id: "history", label: "Histórico", icon: History },
    { id: "record", label: "Ficha", icon: ClipboardList },
    { id: "report", label: "Relatório", icon: FileText },
    { id: "admin", label: "Admin", icon: Settings, adminOnly: true },
  ];

  const visibleItems = navItems.filter((item) => !item.adminOnly || user.role === "admin");

  return (
    <div className="min-h-screen bg-canvas text-ink pb-24 md:pb-10">
      <header className="no-print sticky top-0 z-30 bg-surface/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-5xl mx-auto px-4 h-15 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/maya-logo.png"
              alt={`Logo da ${petName || "Maya"}`}
              className="w-9 h-9 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base text-ink truncate">
                Diário da {petName || "Maya"}
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1" aria-label="Navegação principal">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => onChangeTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-primary-soft text-primary"
                      : "text-ink-muted hover:text-ink hover:bg-surface-muted"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onNewSeizure}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-danger hover:bg-danger/90 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Registrar Crise</span>
              <span className="sm:hidden">Crise</span>
            </button>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-muted text-xs font-medium text-ink">
              {user.role === "admin" && <ShieldCheck className="w-3.5 h-3.5 text-primary" />}
              <span className="max-w-24 truncate">{user.name}</span>
            </span>
            <button
              type="button"
              onClick={onLogout}
              title="Trocar usuário / sair"
              aria-label="Trocar usuário ou sair"
              className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5 sm:pt-7">{children}</main>

      <nav
        aria-label="Navegação mobile"
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur-sm border-t border-border px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-around">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onChangeTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-2.5 rounded-xl text-[11px] font-medium transition-colors cursor-pointer ${
                  active ? "text-primary bg-primary-soft/70" : "text-ink-muted"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
