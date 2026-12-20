import { useEffect } from 'react';

interface GlobalShortcutHandlers {
  onNewChat: () => void;
  onToggleShortcutsModal: () => void;
  onEscape: () => void;
}

/**
 * Global keyboard shortcuts:
 * - Ctrl/Cmd + K: percakapan baru
 * - Ctrl/Cmd + /: tampilkan/tutup daftar pintasan keyboard
 * - Escape: tutup modal atau drawer mobile aktif
 */
export function useGlobalShortcuts({
  onNewChat,
  onToggleShortcutsModal,
  onEscape,
}: GlobalShortcutHandlers): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && !e.altKey && !e.shiftKey && key === 'k') {
        e.preventDefault();
        onNewChat();
        return;
      }

      if (mod && !e.altKey && e.key === '/') {
        e.preventDefault();
        onToggleShortcutsModal();
        return;
      }

      if (e.key === 'Escape') {
        onEscape();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onEscape, onNewChat, onToggleShortcutsModal]);
}
