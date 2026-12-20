import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Code2,
  Compass,
  FileText,
  History,
  Image as ImageIcon,
  Info,
  KeyRound,
  Languages,
  Lightbulb,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  PenTool,
  Pin,
  Plus,
  Search,
  Settings,
  Trash2,
  UserRound,
  Wand2,
  X,
} from 'lucide-react';
import type { Conversation, NavView } from '../types/vexx';
import type { VerifiedAccountProfile } from '../services/accountService';
import {
  formatRelativeTime,
  groupConversationsByDate,
  sortAndFilterConversations,
} from '../utils/chatHelpers';
import { VexXLogo } from './VexXLogo';

interface SidebarProps {
  open: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onClose: () => void;
  activeView: NavView;
  activeConversationId: string | null;
  conversations: Conversation[];
  onNavigate: (view: NavView) => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onTogglePinConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  apiConfigured: boolean;
  account: VerifiedAccountProfile | null;
  localAvatarUrl: string | null;
  onOpenAccount: () => void;
}

const PRIMARY_MENU: Array<{ id: NavView; label: string; icon: typeof Compass }> = [
  { id: 'chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'recent', label: 'Recent Chats', icon: History },
  { id: 'explore', label: 'Explore AI', icon: Compass },
  { id: 'image-studio', label: 'AI Image Studio', icon: Wand2 },
  { id: 'image', label: 'Image Analysis', icon: ImageIcon },
  { id: 'document', label: 'Document Assistant', icon: FileText },
  { id: 'coding', label: 'Coding Assistant', icon: Code2 },
  { id: 'writing', label: 'Writing Assistant', icon: PenTool },
  { id: 'study', label: 'Study Assistant', icon: BookOpen },
  { id: 'translator', label: 'AI Translator', icon: Languages },
  { id: 'brainstorm', label: 'AI Brainstorming', icon: Lightbulb },
];

const SECONDARY_MENU: Array<{ id: NavView; label: string; icon: typeof Settings }> = [
  { id: 'api-center', label: 'API Key Center', icon: KeyRound },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'about', label: 'About VexX AI', icon: Info },
];

export function Sidebar({
  open,
  collapsed,
  onToggleCollapse,
  onClose,
  activeView,
  activeConversationId,
  conversations,
  onNavigate,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onTogglePinConversation,
  onDeleteConversation,
  apiConfigured,
  account,
  localAvatarUrl,
  onOpenAccount,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [quickQuery, setQuickQuery] = useState('');

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitRename = (id: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) onRenameConversation(id, trimmed);
    setEditingId(null);
  };

  const groupedRecent = useMemo(() => {
    const filtered = sortAndFilterConversations(conversations, quickQuery);
    return groupConversationsByDate(filtered.slice(0, quickQuery.trim() ? 30 : 14));
  }, [conversations, quickQuery]);

  const effectiveAvatar = localAvatarUrl || account?.photoURL || null;

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Navigasi VexX AI"
        className={`vx-surface-secondary vx-border fixed inset-y-0 left-0 z-40 flex w-[288px] shrink-0 flex-col border-r transition-all duration-200 ease-out lg:static lg:visible lg:translate-x-0 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[280px]'
        } ${open ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}
      >
        {/* Brand header */}
        <div
          className={`pt-safe flex h-16 items-center px-3 ${
            collapsed ? 'justify-between lg:justify-center lg:px-2' : 'justify-between'
          }`}
        >
          <button
            type="button"
            onClick={onNewChat}
            title="VexX AI — Percakapan baru (Ctrl+K)"
            className={`flex min-h-[44px] items-center gap-2.5 rounded-xl px-1.5 text-left transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-silver ${
              collapsed ? 'lg:justify-center lg:px-0' : ''
            }`}
          >
            <VexXLogo size={28} className="vx-text shrink-0" />
            <span
              className={`font-display vx-text text-lg font-semibold tracking-tight whitespace-nowrap ${
                collapsed ? 'lg:hidden' : ''
              }`}
            >
              VexX AI
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu navigasi"
            className="vx-text-muted hover:vx-text flex h-11 w-11 items-center justify-center rounded-xl transition-colors lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* New Chat primary action */}
        <div className="px-3 pb-2.5">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            title="Percakapan baru (Ctrl+K)"
            aria-label="Percakapan baru"
            className={`vx-primary-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all duration-150 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-silver ${
              collapsed ? 'lg:px-0' : ''
            }`}
          >
            <Plus className="h-4.5 w-4.5 shrink-0" />
            <span className={`whitespace-nowrap ${collapsed ? 'lg:hidden' : ''}`}>
              Chat Baru
            </span>
          </button>
        </div>

        {/* Scrollable navigation body */}
        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          <div className="space-y-0.5">
            {PRIMARY_MENU.map(({ id, label, icon: Icon }) => {
              const isActive = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onNavigate(id);
                    onClose();
                  }}
                  title={collapsed ? label : undefined}
                  aria-label={label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-silver ${
                    collapsed ? 'lg:justify-center lg:px-0' : ''
                  } ${
                    isActive
                      ? 'vx-surface-card vx-text vx-border border font-medium'
                      : 'vx-text-muted hover:vx-text hover:bg-black/5 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0 opacity-85" />
                  <span className={`truncate whitespace-nowrap ${collapsed ? 'lg:hidden' : ''}`}>
                    {label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Inline quick search + date-grouped Recent Conversations */}
          {conversations.length > 0 && (
            <div className={`mt-5 ${collapsed ? 'lg:hidden' : ''}`}>
              <div className="flex items-center justify-between px-2 pb-2">
                <h2 className="vx-text-subtle text-xs font-medium">Riwayat</h2>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('recent');
                    onClose();
                  }}
                  className="vx-text-subtle hover:vx-text min-h-[44px] px-2 text-xs transition-colors sm:min-h-[32px]"
                >
                  Semua
                </button>
              </div>

              <div className="vx-border mb-2.5 flex min-h-[40px] items-center gap-2 rounded-xl border bg-black/[0.03] px-2.5 dark:bg-white/[0.03]">
                <Search className="vx-text-subtle h-3.5 w-3.5 shrink-0" />
                <input
                  type="search"
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder="Cari riwayat..."
                  aria-label="Cari riwayat percakapan"
                  className="vx-text placeholder:vx-text-subtle min-w-0 flex-1 bg-transparent text-xs focus:outline-none"
                />
                {quickQuery && (
                  <button
                    type="button"
                    onClick={() => setQuickQuery('')}
                    aria-label="Bersihkan pencarian riwayat"
                    className="vx-text-subtle hover:vx-text flex h-11 w-11 items-center justify-center rounded-lg sm:h-8 sm:w-8"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {groupedRecent.length === 0 ? (
                <p className="vx-text-subtle px-2 py-2 text-xs">
                  Tidak ada hasil untuk &ldquo;{quickQuery}&rdquo;.
                </p>
              ) : (
                <div className="space-y-3">
                  {groupedRecent.map((group) => (
                    <div key={group.key}>
                      <p className="vx-text-subtle px-2 pb-1 text-[11px] font-medium">
                        {group.label}
                      </p>
                      <div className="space-y-0.5">
                        {group.items.map((conv) => {
                          const selected = activeView === 'chat' && activeConversationId === conv.id;
                          const isEditing = editingId === conv.id;

                          if (isEditing) {
                            return (
                              <div
                                key={conv.id}
                                className="vx-surface-card vx-border flex items-center gap-1 rounded-xl border px-2 py-1"
                              >
                                <input
                                  type="text"
                                  value={draftTitle}
                                  onChange={(e) => setDraftTitle(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitRename(conv.id);
                                    if (e.key === 'Escape') setEditingId(null);
                                  }}
                                  autoFocus
                                  aria-label="Judul percakapan baru"
                                  className="vx-text min-w-0 flex-1 bg-transparent px-1 text-xs focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => commitRename(conv.id)}
                                  aria-label="Simpan judul percakapan"
                                  className="vx-text flex h-11 w-11 items-center justify-center rounded-lg hover:bg-black/5 sm:h-9 sm:w-9 dark:hover:bg-white/10"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  aria-label="Batal ubah judul"
                                  className="vx-text-muted flex h-11 w-11 items-center justify-center rounded-lg hover:bg-black/5 sm:h-9 sm:w-9 dark:hover:bg-white/10"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            );
                          }

                          return (
                            <div
                              key={conv.id}
                              className={`group flex min-h-[44px] items-center rounded-xl transition-colors ${
                                selected
                                  ? 'vx-text bg-black/8 dark:bg-white/[0.08]'
                                  : 'vx-text-muted hover:vx-text hover:bg-black/5 dark:hover:bg-white/[0.04]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectConversation(conv.id);
                                  onClose();
                                }}
                                className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 px-2.5 text-left"
                                title={`${conv.title} · ${formatRelativeTime(conv.updatedAt)}`}
                              >
                                {conv.pinned ? (
                                  <Pin className="h-3.5 w-3.5 shrink-0 text-silver" />
                                ) : (
                                  <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                                )}
                                <span className="truncate text-[13px]">{conv.title}</span>
                              </button>

                              <div className="flex shrink-0 items-center pr-1 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                                <button
                                  type="button"
                                  onClick={() => onTogglePinConversation(conv.id)}
                                  aria-label={
                                    conv.pinned
                                      ? `Lepas sematan ${conv.title}`
                                      : `Sematkan ${conv.title}`
                                  }
                                  title={conv.pinned ? 'Lepas sematan' : 'Sematkan'}
                                  className={`flex h-11 w-11 items-center justify-center rounded-lg sm:h-9 sm:w-9 ${
                                    conv.pinned ? 'text-silver' : 'vx-text-subtle hover:vx-text'
                                  }`}
                                >
                                  <Pin className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startRename(conv)}
                                  aria-label={`Ubah judul ${conv.title}`}
                                  className="vx-text-subtle hover:vx-text flex h-11 w-11 items-center justify-center rounded-lg sm:h-9 sm:w-9"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteConversation(conv.id)}
                                  aria-label={`Hapus ${conv.title}`}
                                  className="vx-text-subtle flex h-11 w-11 items-center justify-center rounded-lg hover:text-rose-400 sm:h-9 sm:w-9"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </nav>

        {/* Bottom settings, collapse toggle & account */}
        <div className="vx-border pb-safe border-t px-3 pt-2.5">
          <div className="space-y-0.5">
            {SECONDARY_MENU.map(({ id, label, icon: Icon }) => {
              const isActive = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onNavigate(id);
                    onClose();
                  }}
                  title={collapsed ? label : undefined}
                  aria-label={label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors duration-150 ${
                    collapsed ? 'lg:justify-center lg:px-0' : ''
                  } ${
                    isActive
                      ? 'vx-surface-card vx-text vx-border border font-medium'
                      : 'vx-text-muted hover:vx-text hover:bg-black/5 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0 opacity-85" />
                  <span className={`truncate whitespace-nowrap ${collapsed ? 'lg:hidden' : ''}`}>
                    {label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              className={`vx-text-muted hover:vx-text hidden min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-black/5 lg:flex dark:hover:bg-white/[0.04] ${
                collapsed ? 'lg:justify-center lg:px-0' : ''
              }`}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4 shrink-0" />
              ) : (
                <>
                  <PanelLeftClose className="h-4 w-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">Ciutkan Sidebar</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onOpenAccount();
              onClose();
            }}
            title={account ? account.displayName : 'VexX Account'}
            className={`vx-border mt-2 flex min-h-[48px] w-full items-center gap-2.5 rounded-xl border bg-black/[0.03] px-3 py-2 text-left transition-colors hover:border-silver/45 dark:bg-white/[0.04] ${
              collapsed ? 'lg:justify-center lg:px-0' : ''
            }`}
          >
            {effectiveAvatar ? (
              <img
                src={effectiveAvatar}
                alt={account?.displayName || 'Profil VexX'}
                referrerPolicy="no-referrer"
                className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-white/20"
              />
            ) : (
              <div className="vx-border flex h-7 w-7 shrink-0 items-center justify-center rounded-full border bg-black/[0.06] dark:bg-white/[0.08]">
                <UserRound className="vx-text h-3.5 w-3.5" />
              </div>
            )}
            <div className={`min-w-0 flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
              <p className="vx-text truncate text-xs font-semibold">
                {account ? account.displayName : 'VexX Account'}
              </p>
              <p className="vx-text-subtle truncate text-[11px]">
                {account ? account.email : 'Masuk · Guest Mode'}
              </p>
            </div>
          </button>

          <p className={`vx-text-subtle mt-2 px-2 pb-1 text-xs ${collapsed ? 'lg:hidden' : ''}`}>
            Gemini API · {apiConfigured ? 'Siap terhubung' : 'Perlu konfigurasi'}
          </p>
        </div>
      </aside>
    </>
  );
}
