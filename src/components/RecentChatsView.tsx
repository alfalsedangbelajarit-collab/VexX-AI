import { useMemo, useState } from 'react';
import {
  Check,
  Download,
  MessageSquare,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation } from '../types/vexx';
import {
  formatRelativeTime,
  groupConversationsByDate,
  sortAndFilterConversations,
} from '../utils/chatHelpers';
import { ASSISTANT_MODES } from '../utils/config';

interface RecentChatsViewProps {
  conversations: Conversation[];
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onTogglePinConversation: (id: string) => void;
  onExportConversation: (id: string, format: 'md' | 'txt' | 'json') => void;
  onDeleteConversation: (id: string) => void;
  onNewChat: () => void;
}

export function RecentChatsView({
  conversations,
  onSelectConversation,
  onRenameConversation,
  onTogglePinConversation,
  onExportConversation,
  onDeleteConversation,
  onNewChat,
}: RecentChatsViewProps) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const filtered = useMemo(
    () => sortAndFilterConversations(conversations, query),
    [conversations, query]
  );

  const grouped = useMemo(() => groupConversationsByDate(filtered), [filtered]);

  const commitRename = (id: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) onRenameConversation(id, trimmed);
    setEditingId(null);
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 pb-14 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display vx-text text-2xl font-semibold tracking-tight sm:text-3xl">
            Riwayat Percakapan
          </h1>
          <p className="vx-text-muted mt-1.5 text-sm">
            Riwayat tersimpan secara lokal di perangkat Anda melalui IndexedDB.
          </p>
        </div>

        <button
          type="button"
          onClick={onNewChat}
          className="vx-primary-btn inline-flex min-h-[44px] items-center justify-center gap-2 self-start rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>Chat Baru</span>
        </button>
      </div>

      {/* Search bar */}
      {conversations.length > 0 && (
        <div className="vx-glass vx-border mt-6 flex min-h-[48px] items-center gap-2.5 rounded-2xl border px-3.5 py-2">
          <Search className="vx-text-subtle h-4 w-4 shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari judul atau isi percakapan..."
            aria-label="Cari percakapan"
            className="vx-text placeholder:vx-text-subtle min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Bersihkan pencarian"
              className="vx-text-subtle hover:vx-text flex h-11 w-11 items-center justify-center rounded-xl sm:h-10 sm:w-10"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Results list */}
      {conversations.length === 0 ? (
        <div className="vx-glass vx-border mt-8 flex flex-col items-center justify-center rounded-3xl border px-6 py-14 text-center">
          <MessageSquare className="vx-text-subtle h-9 w-9 opacity-60" />
          <h2 className="font-display vx-text mt-4 text-lg font-semibold">
            Belum ada percakapan
          </h2>
          <p className="vx-text-muted mt-1.5 max-w-sm text-sm">
            Mulai percakapan pertama Anda dan riwayatnya akan tersimpan otomatis di sini.
          </p>
          <button
            type="button"
            onClick={onNewChat}
            className="vx-primary-btn mt-5 min-h-[44px] rounded-xl px-5 text-sm font-semibold"
          >
            Mulai Chat Pertama
          </button>
        </div>
      ) : grouped.length === 0 ? (
        <div className="vx-glass vx-border mt-8 rounded-2xl border px-6 py-10 text-center">
          <p className="vx-text-muted text-sm">
            Tidak ditemukan percakapan untuk kata kunci &ldquo;{query}&rdquo;.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {grouped.map((group) => (
            <section key={group.key} aria-label={group.label}>
              <h2 className="vx-text-subtle mb-2 px-1 text-xs font-semibold tracking-wide uppercase">
                {group.label} · {group.items.length}
              </h2>
              <div className="vx-border vx-glass divide-y divide-black/10 overflow-hidden rounded-2xl border dark:divide-white/[0.08]">
                {group.items.map((conv) => {
                  const isEditing = editingId === conv.id;
                  const modeLabel = ASSISTANT_MODES[conv.mode]?.shortTitle ?? 'Chat';
                  const lastPreview =
                    conv.messages.find((m) => m.role === 'user')?.content || 'Lampiran file';

                  return (
                    <div
                      key={conv.id}
                      className="flex items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-black/[0.03] sm:gap-3 dark:hover:bg-white/[0.03]"
                    >
                      {isEditing ? (
                        <div className="flex flex-1 items-center gap-2">
                          <input
                            type="text"
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename(conv.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                            aria-label="Ubah judul percakapan"
                            className="vx-surface-card vx-border vx-text min-h-[44px] min-w-0 flex-1 rounded-xl border px-3 py-2 text-sm focus:border-silver/60 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => commitRename(conv.id)}
                            aria-label="Simpan judul"
                            className="vx-primary-btn flex h-11 w-11 items-center justify-center rounded-xl"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Batal"
                            className="vx-text-muted flex h-11 w-11 items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onSelectConversation(conv.id)}
                            className="min-h-[44px] min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-1.5">
                              {conv.pinned && (
                                <Pin
                                  className="h-3.5 w-3.5 shrink-0 text-silver"
                                  aria-label="Disematkan"
                                />
                              )}
                              <p className="font-display vx-text truncate text-[15px] font-semibold">
                                {conv.title}
                              </p>
                            </div>
                            <p className="vx-text-muted mt-0.5 truncate text-xs">{lastPreview}</p>
                            <p className="vx-text-subtle mt-1 text-xs tabular-nums">
                              {modeLabel} · {conv.messages.length} pesan ·{' '}
                              {formatRelativeTime(conv.updatedAt)}
                            </p>
                          </button>

                          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                            <button
                              type="button"
                              onClick={() => onTogglePinConversation(conv.id)}
                              aria-label={
                                conv.pinned
                                  ? `Lepas sematan ${conv.title}`
                                  : `Sematkan ${conv.title}`
                              }
                              title={conv.pinned ? 'Lepas sematan' : 'Sematkan percakapan'}
                              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors hover:bg-black/5 sm:h-10 sm:w-10 dark:hover:bg-white/[0.06] ${
                                conv.pinned ? 'text-silver' : 'vx-text-subtle hover:vx-text'
                              }`}
                            >
                              <Pin className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onExportConversation(conv.id, 'md')}
                              aria-label={`Ekspor Markdown ${conv.title}`}
                              title="Ekspor ke Markdown (.md)"
                              className="vx-text-subtle hover:vx-text hidden h-10 items-center gap-1 rounded-xl px-2.5 text-xs font-medium transition-colors hover:bg-black/5 sm:inline-flex dark:hover:bg-white/[0.06]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>MD</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onExportConversation(conv.id, 'txt')}
                              aria-label={`Ekspor Teks ${conv.title}`}
                              title="Ekspor ke Teks Biasa (.txt)"
                              className="vx-text-subtle hover:vx-text hidden h-10 items-center gap-1 rounded-xl px-2.5 text-xs font-medium transition-colors hover:bg-black/5 sm:inline-flex dark:hover:bg-white/[0.06]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>TXT</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onExportConversation(conv.id, 'json')}
                              aria-label={`Ekspor JSON ${conv.title}`}
                              title="Ekspor ke JSON (.json)"
                              className="vx-text-subtle hover:vx-text hidden h-10 items-center gap-1 rounded-xl px-2.5 text-xs font-medium transition-colors hover:bg-black/5 md:inline-flex dark:hover:bg-white/[0.06]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>JSON</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(conv.id);
                                setDraftTitle(conv.title);
                              }}
                              aria-label={`Ubah judul ${conv.title}`}
                              className="vx-text-subtle hover:vx-text flex h-11 w-11 items-center justify-center rounded-xl transition-colors hover:bg-black/5 sm:h-10 sm:w-10 dark:hover:bg-white/[0.06]"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteConversation(conv.id)}
                              aria-label={`Hapus ${conv.title}`}
                              className="vx-text-subtle flex h-11 w-11 items-center justify-center rounded-xl transition-colors hover:bg-rose-500/10 hover:text-rose-400 sm:h-10 sm:w-10"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
