import React, { useState } from 'react';
import {
  Flame,
  LayoutDashboard,
  Users,
  Video,
  Send,
  History,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import type { PageKey } from '../types';

interface LayoutProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
  username: string;
  onLogout: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ key: PageKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { key: 'friends', label: 'Friends', icon: Users },
  { key: 'videos', label: 'Videos', icon: Video },
  { key: 'test-send', label: 'Test Send', icon: Send },
  { key: 'logs', label: 'Logs & History', icon: History },
  { key: 'settings', label: 'Settings & Session', icon: Settings },
];

export const Layout: React.FC<LayoutProps> = ({ activePage, onNavigate, username, onLogout, children }) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderNav = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-zinc-800/80 px-5 py-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-orange-500 shadow-lg shadow-rose-500/20">
          <Flame className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-sm font-bold tracking-tight text-white">Streak Sender</h1>
          <p className="text-[11px] text-zinc-400">TikTok Daily 03:00 WIB</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
          const active = activePage === key;
          return (
            <button
              key={key}
              onClick={() => {
                onNavigate(key);
                setMobileOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                active
                  ? 'bg-rose-500/15 text-rose-300 ring-1 ring-inset ring-rose-500/30'
                  : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-zinc-800/80 p-3">
        <div className="mb-2 flex items-center justify-between rounded-xl bg-surface-800/80 px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-zinc-200">{username}</p>
            <p className="text-[11px] text-zinc-500">Admin Panel</p>
          </div>
          <button
            onClick={onLogout}
            title="Logout"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-700/70 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-surface-950 text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-zinc-800/80 bg-surface-900 lg:block">
        <div className="sticky top-0 h-screen">{renderNav()}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64 bg-surface-900 shadow-2xl">{renderNav()}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-zinc-800/80 bg-surface-950/90 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2.5">
            <Flame className="h-5 w-5 text-rose-500" />
            <span className="text-sm font-bold">TikTok Streak Sender</span>
          </div>
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="rounded-lg border border-zinc-800 p-2 text-zinc-300"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
};
