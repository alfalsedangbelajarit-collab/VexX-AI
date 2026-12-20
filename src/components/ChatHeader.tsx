import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Download,
  FileCode2,
  FileText,
  Keyboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  Settings2,
  UserRound,
} from 'lucide-react';
import type { Conversation, NavView } from '../types/vexx';
import type { VerifiedAccountProfile } from '../services/accountService';
import type { RateLimitSnapshot } from '../utils/rateLimitHeaders';
import { VexXLogo } from './VexXLogo';
import { GoogleBrandMark } from './AccountAuthModal';

interface ChatHeaderProps {
  activeView: NavView;
  showChatShell: boolean;
  hasMessages: boolean;
  headerTitle: string;
  activeModeShortTitle: string;
  activeModelName: string;
  activeConversation: Conversation | null;
  sidebarCollapsed: boolean;
  onOpenMobileSidebar: () => void;
  onToggleDesktopSidebar: () => void;
  onNewChat: () => void;
  onNavigateSettings: () => void;
  onTogglePin: (id: string) => void;
  onExportConversation: (id: string, format: 'md' | 'txt' | 'json') => void;
  onOpenShortcuts: () => void;
  rateLimitQuota: RateLimitSnapshot | null;
  rateLimitResetSeconds: number;
  account: VerifiedAccountProfile | null;
  effectiveAvatar: string | null;
  onOpenAccount: () => void;
}

export function ChatHeader({
  activeView,
  showChatShell,
  hasMessages,
  headerTitle,
  activeModeShortTitle,
  activeModelName,
  activeConversation,
  sidebarCollapsed,
  onOpenMobileSidebar,
  onToggleDesktopSidebar,
  onNewChat,
  onNavigateSettings,
  onTogglePin,
  onExportConversation,
  onOpenShortcuts,
  rateLimitQuota,
  rateLimitResetSeconds,
  account,
  effectiveAvatar,
  onOpenAccount,
}: ChatHeaderProps) {
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exportMenuOpen]);

  const titleText =
    showChatShell && activeConversation ? activeConversation.title : headerTitle;
  const quotaLow =
    rateLimitQuota !== null && rateLimitQuota.remaining <= Math.max(2, Math.floor(rateLimitQuota.limit * 0.2));

  return (
    <header className="pt-safe vx-border relative z-20 flex min-h-[58px] shrink-0 items-center justify-between gap-2 border-b bg-black/[0.02] px-2.5 backdrop-blur-md sm:min-h-[64px] sm:gap-3 sm:px-4 dark:bg-[#08090B]/60">
      {/* Left: sidebar toggle + brand + truncated title + mode badge */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Buka menu navigasi"
          className="vx-text-muted hover:vx-text flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-black/5 lg:hidden dark:hover:bg-white/[0.06]"
        >
          <Menu className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          title={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          className="vx-text-muted hover:vx-text hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-black/5 lg:flex dark:hover:bg-white/[0.06]"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="h-4.5 w-4.5" />
          ) : (
            <PanelLeftClose className="h-4.5 w-4.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onNewChat}
          className="flex h-11 shrink-0 items-center gap-2 rounded-xl px-1.5 text-left transition-opacity hover:opacity-90"
          title="Percakapan baru (Ctrl+K)"
        >
          <VexXLogo size={24} className="vx-text shrink-0" />
          <span
            className={`font-display vx-text text-[15px] font-semibold tracking-tight whitespace-nowrap sm:text-base ${
              activeConversation || activeView !== 'chat' ? 'hidden sm:inline' : 'inline'
            }`}
          >
            VexX AI
          </span>
        </button>

        <div className="flex min-w-0 flex-1 items-center gap-2">
          {(activeConversation || activeView !== 'chat') && (
            <>
              <span className="vx-text-subtle hidden shrink-0 sm:inline" aria-hidden="true">
                ·
              </span>
              <h1
                className="vx-text truncate text-sm font-semibold sm:text-[15px]"
                title={titleText}
              >
                {titleText}
              </h1>
            </>
          )}

          {showChatShell && (
            <span className="vx-border vx-text-muted hidden shrink-0 rounded-lg border bg-black/[0.03] px-2 py-0.5 text-[11px] font-medium whitespace-nowrap md:inline-flex dark:bg-white/[0.04]">
              {activeModeShortTitle}
            </span>
          )}
        </div>
      </div>

      {/* Right: quota indicator + conversation actions + model + shortcuts + account */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        {rateLimitQuota && (
          <div
            title={`Sisa kuota permintaan dari server${
              rateLimitResetSeconds > 0 ? ` · reset dalam ${rateLimitResetSeconds} dtk` : ''
            }`}
            className={`vx-border hidden items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11.5px] font-medium tabular-nums xl:inline-flex ${
              quotaLow
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'vx-text-muted bg-black/[0.03] dark:bg-white/[0.04]'
            }`}
          >
            <Activity className="h-3.5 w-3.5 shrink-0" />
            <span>
              {rateLimitQuota.remaining}/{rateLimitQuota.limit} req
            </span>
          </div>
        )}

        {showChatShell && activeConversation && hasMessages && (
          <>
            <button
              type="button"
              onClick={() => onTogglePin(activeConversation.id)}
              aria-label={activeConversation.pinned ? 'Lepas sematan chat' : 'Sematkan chat'}
              title={activeConversation.pinned ? 'Lepas sematan' : 'Sematkan chat'}
              className={`vx-border hidden h-11 w-11 items-center justify-center rounded-xl border bg-black/[0.03] transition-colors sm:flex dark:bg-white/[0.04] ${
                activeConversation.pinned
                  ? 'border-silver/50 vx-text'
                  : 'vx-text-muted hover:vx-text'
              }`}
            >
              <Pin className="h-4 w-4" />
            </button>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setExportMenuOpen((v) => !v)}
                aria-expanded={exportMenuOpen}
                aria-haspopup="menu"
                aria-label="Ekspor percakapan"
                title="Ekspor (.md / .txt)"
                className="vx-border vx-text-muted hover:vx-text hidden h-11 w-11 items-center justify-center rounded-xl border bg-black/[0.03] transition-colors sm:flex dark:bg-white/[0.04]"
              >
                <Download className="h-4 w-4" />
              </button>

              {exportMenuOpen && (
                <div
                  role="menu"
                  aria-label="Pilih format ekspor"
                  className="vx-glass-strong vx-border-strong absolute right-0 mt-2 w-48 rounded-2xl border p-1.5 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onExportConversation(activeConversation.id, 'md');
                      setExportMenuOpen(false);
                    }}
                    className="vx-text flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/[0.08]"
                  >
                    <FileCode2 className="h-4 w-4 shrink-0 opacity-80" />
                    <span>Markdown (.md)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onExportConversation(activeConversation.id, 'txt');
                      setExportMenuOpen(false);
                    }}
                    className="vx-text flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/[0.08]"
                  >
                    <FileText className="h-4 w-4 shrink-0 opacity-80" />
                    <span>Teks Biasa (.txt)</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {showChatShell && (
          <button
            type="button"
            onClick={onNavigateSettings}
            aria-label={`Model aktif ${activeModelName}. Buka pengaturan model`}
            title={`Model aktif: ${activeModelName}`}
            className="vx-border vx-text-muted hover:vx-text hidden h-11 items-center gap-2 rounded-xl border bg-black/[0.03] px-3 text-xs font-medium whitespace-nowrap transition-colors md:inline-flex dark:bg-white/[0.04]"
          >
            <span className="max-w-[140px] truncate">{activeModelName}</span>
            <Settings2 className="h-3.5 w-3.5 shrink-0 opacity-80" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Pintasan keyboard (Ctrl+/)"
          title="Pintasan keyboard (Ctrl+/)"
          className="vx-border vx-text-muted hover:vx-text hidden h-11 w-11 items-center justify-center rounded-xl border bg-black/[0.03] transition-colors sm:flex dark:bg-white/[0.04]"
        >
          <Keyboard className="h-4 w-4" />
        </button>

        {showChatShell && hasMessages && (
          <button
            type="button"
            onClick={onNewChat}
            aria-label="Percakapan baru"
            title="New Chat"
            className="vx-border vx-text-muted hover:vx-text flex h-11 w-11 items-center justify-center rounded-xl border bg-black/[0.03] transition-colors sm:hidden dark:bg-white/[0.04]"
          >
            <Plus className="h-4.5 w-4.5" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenAccount}
          aria-label={account ? `Akun ${account.displayName}` : 'Masuk ke VexX Account'}
          className={`vx-border inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl border transition-colors ${
            account
              ? 'bg-black/[0.04] px-2 sm:pr-3 dark:bg-white/[0.06]'
              : 'bg-black/[0.03] px-3 text-xs font-medium whitespace-nowrap hover:border-silver/50 dark:bg-white/[0.05]'
          }`}
        >
          {effectiveAvatar ? (
            <img
              src={effectiveAvatar}
              alt={account?.displayName || 'Profil VexX'}
              referrerPolicy="no-referrer"
              className="h-7 w-7 rounded-full object-cover ring-1 ring-white/20"
            />
          ) : account ? (
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10">
              <UserRound className="vx-text h-3.5 w-3.5" />
            </div>
          ) : (
            <GoogleBrandMark size={16} />
          )}
          <span className="vx-text hidden text-xs font-medium sm:inline">
            {account ? account.displayName.split(' ')[0] : 'Masuk'}
          </span>
        </button>
      </div>
    </header>
  );
}
