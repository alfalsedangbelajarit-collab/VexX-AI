import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ArrowDown } from 'lucide-react';
import type {
  AssistantModeId,
  ChatAttachment,
  ChatMessage,
  ConnectionStatus,
  Conversation,
  GeminiModelOption,
  NavView,
  UserPreferences,
} from './types/vexx';
import {
  ASSISTANT_MODES,
  DEFAULT_MODELS,
  getFontSizeClass,
  getSystemPromptPreset,
} from './utils/config';
import {
  createId,
  exportConversationAsJson,
  exportConversationAsMarkdown,
  exportConversationAsPlainText,
  generateConversationTitle,
  makeSafeDownloadFilename,
  markdownToPlainText,
  sortConversationsWithPins,
} from './utils/chatHelpers';
import {
  clearAllConversations,
  compressAvatarFile,
  deleteConversationById,
  deleteLocalAvatar,
  listConversations,
  loadLocalAvatar,
  loadPreferences,
  saveLocalAvatar,
  savePreferences,
  saveGeneratedImage,
  upsertConversation,
} from './utils/storage';
import {
  deleteGeminiKey,
  ensureSession,
  fetchAvailableModels,
  fetchGeminiStatus,
  fetchServerHealth,
  generateGeminiImage,
  saveGeminiKey,
  streamGeminiChat,
  synthesizeGeminiTts,
  testGeminiConnection,
} from './utils/geminiClient';
import { SplashIntro } from './components/SplashIntro';
import { Sidebar } from './components/Sidebar';
import { ChatHeader } from './components/ChatHeader';
import { MoonBackdrop, HeroMoonOrb } from './components/MoonBackdrop';
import { ChatMessageItem } from './components/ChatMessageItem';
import { ChatComposer } from './components/ChatComposer';
import { ExploreView } from './components/ExploreView';
import { RecentChatsView } from './components/RecentChatsView';
import { SettingsView } from './components/SettingsView';
import { AboutView } from './components/AboutView';
import { ApiKeyCenterView, type ModelTestState } from './components/ApiKeyCenterView';
import { ImageStudioView } from './components/ImageStudioView';
import { AccountAuthModal } from './components/AccountAuthModal';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import { useRateLimitQuota } from './hooks/useRateLimitQuota';
import { auth } from './firebase';
import {
  changeAccountPassword,
  deleteUserAccount,
  ensureUserProfileDoc,
  extractGoogleAccountId,
  extractPrimaryProvider,
  fetchCloudConversations,
  isFirestoreOfflineError,
  loginWithEmail,
  loginWithGoogle,
  logoutAccount,
  mapFirebaseAuthError,
  registerWithEmail,
  removeCloudConversation,
  renameCloudConversation,
  resendVerification,
  sendPasswordReset,
  toggleCloudConversationPin,
  updateAccountDisplayName,
  upsertCloudConversation,
  verifyIdTokenOnBackend,
  type VerifiedAccountProfile,
} from './services/accountService';

const MODE_VIEWS = new Set<NavView>([
  'image',
  'coding',
  'writing',
  'study',
  'translator',
  'document',
  'brainstorm',
]);

function isChatLikeView(view: NavView): boolean {
  return view === 'chat' || MODE_VIEWS.has(view);
}

function getModeForView(view: NavView): AssistantModeId {
  if (
    view === 'image' ||
    view === 'coding' ||
    view === 'writing' ||
    view === 'study' ||
    view === 'translator' ||
    view === 'document' ||
    view === 'brainstorm'
  ) {
    return view;
  }
  return 'general';
}

export default function App() {
  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') !== '1';
  });

  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [models, setModels] = useState<GeminiModelOption[]>(DEFAULT_MODELS);
  const [modelsSource, setModelsSource] = useState<'curated' | 'api'>('curated');
  const [modelsNote, setModelsNote] = useState<string | undefined>(undefined);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<NavView>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [composerMode, setComposerMode] = useState<'chat' | 'image'>('chat');
  const [imageModel, setImageModel] = useState<string>('gemini-3.1-flash-lite-image');
  const [imageAspectRatio, setImageAspectRatio] = useState<string>('1:1');
  const [imageQuality, setImageQuality] = useState<string>('1K');
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [generatingImageMessageId, setGeneratingImageMessageId] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [speechStatus, setSpeechStatus] = useState<'idle' | 'loading' | 'playing' | 'paused'>('idle');
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [modelTestStates, setModelTestStates] = useState<Record<string, ModelTestState>>({});

  const [connection, setConnection] = useState<ConnectionStatus>({
    checked: false,
    configured: false,
    testing: false,
    connected: null,
    quotaStatus: 'unknown',
    limitInfo: null,
    lastError: null,
  });

  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const { quota: rateLimitQuota, resetInSeconds: rateLimitResetSeconds } = useRateLimitQuota();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<VerifiedAccountProfile | null>(null);
  const [localAvatarUrl, setLocalAvatarUrl] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [cloudSyncedIds, setCloudSyncedIds] = useState<Set<string>>(() => new Set());

  const abortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const inFlightRef = useRef(false);
  const imageInFlightRef = useRef(false);
  const testInFlightRef = useRef(false);
  const saveKeyInFlightRef = useRef(false);
  const modelTestInFlightRef = useRef<Set<string>>(new Set());
  const streamRunIdRef = useRef(0);
  const rafFlushRef = useRef<number | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const userScrolledUpRef = useRef(false);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const conversationsRef = useRef<Conversation[]>([]);
  conversationsRef.current = conversations;

  const applyCooldown = useCallback(
    (retryAt?: number | null, retryAfterSeconds?: number | null, fallbackSeconds = 0) => {
      const now = Date.now();
      let target: number | null = null;
      if (typeof retryAt === 'number' && Number.isFinite(retryAt) && retryAt > now) {
        target = Math.min(retryAt, now + 300_000);
      } else if (
        typeof retryAfterSeconds === 'number' &&
        Number.isFinite(retryAfterSeconds) &&
        retryAfterSeconds > 0
      ) {
        target = Math.min(now + Math.ceil(retryAfterSeconds * 1000), now + 300_000);
      } else if (fallbackSeconds > 0) {
        target = now + Math.ceil(fallbackSeconds * 1000);
      }
      if (target) {
        setCooldownUntil((prev) => (prev && prev > target! ? prev : target));
      }
    },
    []
  );

  // Live 1-second countdown ticker while a 429 cooldown is active
  useEffect(() => {
    if (!cooldownUntil) {
      setCooldownSeconds(0);
      return;
    }
    const tick = () => {
      const remaining = Math.ceil((cooldownUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setCooldownSeconds(0);
        setCooldownUntil(null);
      } else {
        setCooldownSeconds(remaining);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  // Sync theme class on <html> for Tailwind v4 @custom-variant dark
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', preferences.theme === 'dark' ? '#08090B' : '#F3F4F6');
    }
  }, [preferences.theme]);

  // Load saved conversations from IndexedDB (Guest Mode / local cache)
  useEffect(() => {
    let active = true;
    listConversations()
      .then((items) => {
        if (active) setConversations(items);
      })
      .catch(() => {
        // Fallback already handled inside storage.ts
      });
    return () => {
      active = false;
    };
  }, []);

  // Auth readiness gate & backend ID token verification + account-scoped Firestore sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setAccount(null);
        setLocalAvatarUrl(null);
        setCloudSyncedIds(new Set());
        setAuthReady(true);
        return;
      }

      void loadLocalAvatar(user.uid).then((saved) => {
        setLocalAvatarUrl(saved);
      });

      const fallbackProfile: VerifiedAccountProfile = {
        uid: user.uid,
        email: user.email || '',
        emailVerified: user.emailVerified,
        displayName: user.displayName || user.email?.split('@')[0] || 'Pengguna VexX',
        photoURL: user.photoURL && user.photoURL.startsWith('https://') ? user.photoURL : null,
        provider: extractPrimaryProvider(user),
        googleAccountId: extractGoogleAccountId(user),
        backendVerified: false,
      };
      setAccount(fallbackProfile);
      setAuthReady(true);

      // Verify Firebase ID Token on backend (never trusts raw browser profile fields)
      const verified = await verifyIdTokenOnBackend(user);
      if (verified.verified && verified.profile) {
        setAccount(verified.profile);
      }

      if (user.emailVerified) {
        try {
          await ensureUserProfileDoc(user);
          const cloudChats = await fetchCloudConversations(user.uid);
          cloudHydratedUidRef.current = user.uid;
          setCloudSyncedIds(new Set(cloudChats.map((c) => c.id)));
          if (cloudChats.length > 0) {
            setConversations((prev) => {
              const map = new Map<string, Conversation>();
              for (const item of prev) map.set(item.id, item);
              for (const item of cloudChats) map.set(item.id, item);
              return sortConversationsWithPins(Array.from(map.values()));
            });
          }
        } catch (err) {
          if (isFirestoreOfflineError(err)) {
            cloudHydratedUidRef.current = null;
          }
        }
      } else {
        cloudHydratedUidRef.current = null;
      }
    });
    return unsubscribe;
  }, []);

  // Retry initial cloud hydration automatically when connectivity returns
  useEffect(() => {
    const handleOnline = () => {
      if (!firebaseUser || !firebaseUser.emailVerified) return;
      if (cloudHydratedUidRef.current === firebaseUser.uid) return;
      void (async () => {
        try {
          await ensureUserProfileDoc(firebaseUser);
          const cloudChats = await fetchCloudConversations(firebaseUser.uid);
          cloudHydratedUidRef.current = firebaseUser.uid;
          setCloudSyncedIds(new Set(cloudChats.map((c) => c.id)));
          if (cloudChats.length > 0) {
            setConversations((prev) => {
              const map = new Map<string, Conversation>();
              for (const item of prev) map.set(item.id, item);
              for (const item of cloudChats) map.set(item.id, item);
              return sortConversationsWithPins(Array.from(map.values()));
            });
          }
        } catch {
          // Remain safely in local IndexedDB mode until next retry or manual sync
        }
      })();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [firebaseUser]);

  // Bootstrap isolated session token, server health, status dashboard, and available models
  useEffect(() => {
    let active = true;
    ensureSession()
      .then(() => Promise.all([fetchServerHealth(), fetchGeminiStatus().catch(() => null)]))
      .then(([health, status]) => {
        if (!active) return;
        if (Array.isArray(health.models) && health.models.length > 0) {
          setModels(health.models);
        }
        const effectiveConfigured = Boolean(status?.configured ?? health.configured);
        setConnection((prev) => ({
          ...prev,
          checked: true,
          configured: effectiveConfigured,
          keySource: status?.keySource ?? health.keySource ?? (effectiveConfigured ? 'server' : 'none'),
          maskedKey: status?.maskedKey ?? health.maskedKey ?? null,
          keyUpdatedAt: status?.keyUpdatedAt ?? null,
          persistentStorageConfigured: status?.persistentStorageConfigured ?? health.persistentStorageConfigured ?? false,
          connected:
            status?.connectionState === 'connected'
              ? true
              : status?.connectionState === 'failed'
                ? false
                : null,
          lastTestedAt: status?.lastTestedAt ?? undefined,
          lastLatencyMs: status?.lastLatencyMs ?? undefined,
          activeModel: status?.lastTestedModel ?? undefined,
          quotaStatus: status?.quotaStatus ?? 'unknown',
          limitInfo: status?.limitInfo ?? null,
          lastError: status?.lastError ?? null,
          httpStatus: status?.lastError?.status,
          message: effectiveConfigured
            ? status?.connectionState === 'connected'
              ? `Model ${status.lastTestedModel || health.defaultModel} siap digunakan.`
              : undefined
            : 'Belum ada Gemini API Key aktif. Buka Settings → Gemini API atau API Key Center.',
        }));
        if (status?.limitInfo?.retryAt && status.limitInfo.retryAt > Date.now()) {
          applyCooldown(status.limitInfo.retryAt, status.limitInfo.retryAfterSeconds);
        }
      })
      .catch(() => {
        if (!active) return;
        setConnection((prev) => ({
          ...prev,
          checked: true,
          configured: false,
          keySource: 'none',
          connected: false,
          message: 'Server proxy VexX AI tidak merespons.',
        }));
      });
    return () => {
      active = false;
    };
  }, []);

  // Stop speech synthesis, Gemini TTS audio, and pending rAF on unmount
  useEffect(() => {
    const cache = ttsCacheRef.current;
    return () => {
      abortRef.current?.abort();
      ttsAbortRef.current?.abort();
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
        ttsAudioRef.current = null;
      }
      cache.clear();
      if (rafFlushRef.current !== null) {
        cancelAnimationFrame(rafFlushRef.current);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const activeModeId: AssistantModeId = useMemo(() => {
    if (activeView === 'chat' && activeConversation) {
      return activeConversation.mode;
    }
    return getModeForView(activeView);
  }, [activeView, activeConversation]);

  const activeMode = ASSISTANT_MODES[activeModeId];
  const fontSizeClass = getFontSizeClass(preferences.fontSize);

  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      if (!preferences.autoScroll || userScrolledUpRef.current) return;
      bottomAnchorRef.current?.scrollIntoView({ behavior, block: 'end' });
    },
    [preferences.autoScroll]
  );

  const handleChatScroll = useCallback(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const scrolledUp = distanceFromBottom > 120;
    userScrolledUpRef.current = scrolledUp;
    setShowScrollToBottom(scrolledUp);
  }, []);

  const handleJumpToBottom = useCallback(() => {
    userScrolledUpRef.current = false;
    setShowScrollToBottom(false);
    bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, []);

  useEffect(() => {
    if (activeConversation && activeConversation.messages.length > 0) {
      scrollToBottom('smooth');
    } else {
      userScrolledUpRef.current = false;
      setShowScrollToBottom(false);
    }
  }, [activeConversation?.messages.length, scrollToBottom, activeConversation]);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      return next;
    });
  }, []);

  const persistConversation = useCallback(
    (updated: Conversation, syncToCloud = true) => {
      setConversations((prev) => {
        const filtered = prev.filter((c) => c.id !== updated.id);
        return sortConversationsWithPins([updated, ...filtered]);
      });
      void upsertConversation(updated);
      if (syncToCloud && firebaseUser && firebaseUser.emailVerified) {
        void upsertCloudConversation(firebaseUser.uid, updated)
          .then(() => {
            setCloudSyncedIds((prev) => {
              if (prev.has(updated.id)) return prev;
              const next = new Set(prev);
              next.add(updated.id);
              return next;
            });
          })
          .catch(() => {
            // Logged by handleFirestoreError; local IndexedDB copy remains safe
          });
      }
    },
    [firebaseUser]
  );

  const handleStopGenerating = useCallback(() => {
    streamRunIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRef.current = false;
    setIsGenerating(false);
  }, []);

  const stopSpeech = useCallback(() => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.currentTime = 0;
      ttsAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
    setSpeechStatus('idle');
  }, []);

  const handleNewChat = useCallback(
    (mode: AssistantModeId = 'general') => {
      handleStopGenerating();
      stopSpeech();
      setActiveConversationId(null);
      setInput('');
      setPendingAttachments([]);
      setActiveView(mode === 'general' ? 'chat' : mode);
    },
    [handleStopGenerating, stopSpeech]
  );

  const handleNavigate = useCallback(
    (view: NavView) => {
      stopSpeech();
      if (MODE_VIEWS.has(view)) {
        // Opening a specialist assistant starts a clean thread in that mode
        handleStopGenerating();
        setActiveConversationId(null);
        setPendingAttachments([]);
      }
      setActiveView(view);
    },
    [handleStopGenerating, stopSpeech]
  );

  const handleSelectConversation = useCallback(
    (id: string) => {
      handleStopGenerating();
      stopSpeech();
      setActiveConversationId(id);
      setActiveView('chat');
      setPendingAttachments([]);
    },
    [handleStopGenerating, stopSpeech]
  );

  const handleRenameConversation = useCallback(
    (id: string, title: string) => {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          const updated = { ...c, title, updatedAt: Date.now() };
          void upsertConversation(updated);
          if (firebaseUser && firebaseUser.emailVerified && cloudSyncedIds.has(id)) {
            void renameCloudConversation(firebaseUser.uid, id, title).catch(() => {});
          }
          return updated;
        })
      );
    },
    [cloudSyncedIds, firebaseUser]
  );

  const handleTogglePin = useCallback(
    (id: string) => {
      setConversations((prev) => {
        const nextList = prev.map((c) => {
          if (c.id !== id) return c;
          const nextPinned = !c.pinned;
          const updated = { ...c, pinned: nextPinned };
          void upsertConversation(updated);
          if (firebaseUser && firebaseUser.emailVerified && cloudSyncedIds.has(id)) {
            void toggleCloudConversationPin(firebaseUser.uid, id, nextPinned).catch(() => {});
          }
          return updated;
        });
        return sortConversationsWithPins(nextList);
      });
    },
    [cloudSyncedIds, firebaseUser]
  );

  const handleExportConversation = useCallback((id: string, format: 'md' | 'txt' | 'json') => {
    const conv = conversationsRef.current.find((c) => c.id === id);
    if (!conv) return;
    const content =
      format === 'json'
        ? exportConversationAsJson(conv)
        : format === 'txt'
          ? exportConversationAsPlainText(conv)
          : exportConversationAsMarkdown(conv);
    const mime =
      format === 'json'
        ? 'application/json;charset=utf-8'
        : format === 'txt'
          ? 'text/plain;charset=utf-8'
          : 'text/markdown;charset=utf-8';
    const filename = makeSafeDownloadFilename(conv.title, format);
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);

  const handleRequestDeleteConversation = useCallback((id: string) => {
    setPendingDeleteId(id);
  }, []);

  const handleConfirmDeleteConversation = useCallback(() => {
    const id = pendingDeleteId;
    if (!id) return;
    setPendingDeleteId(null);
    if (activeConversationId === id) {
      handleStopGenerating();
      setActiveConversationId(null);
    }
    setConversations((prev) => prev.filter((c) => c.id !== id));
    void deleteConversationById(id);
    if (firebaseUser && firebaseUser.emailVerified && cloudSyncedIds.has(id)) {
      void removeCloudConversation(firebaseUser.uid, id).catch(() => {});
      setCloudSyncedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }, [activeConversationId, cloudSyncedIds, firebaseUser, handleStopGenerating, pendingDeleteId]);

  const handleClearHistory = useCallback(() => {
    const idsToDelete = [...cloudSyncedIds];
    handleStopGenerating();
    stopSpeech();
    setConversations([]);
    setActiveConversationId(null);
    void clearAllConversations();
    if (firebaseUser && firebaseUser.emailVerified) {
      for (const cid of idsToDelete) {
        void removeCloudConversation(firebaseUser.uid, cid).catch(() => {});
      }
      setCloudSyncedIds(new Set());
    }
  }, [cloudSyncedIds, firebaseUser, handleStopGenerating, stopSpeech]);

  const handleGoogleLogin = useCallback(async () => {
    try {
      await loginWithGoogle();
      return { ok: true, message: 'Berhasil masuk dengan akun Google.' };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    }
  }, []);

  const handleEmailLogin = useCallback(async (email: string, password: string) => {
    try {
      await loginWithEmail(email, password);
      return { ok: true, message: 'Berhasil masuk ke VexX Account.' };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    }
  }, []);

  const handleEmailRegister = useCallback(
    async (name: string, email: string, password: string) => {
      try {
        await registerWithEmail(name, email, password);
        return {
          ok: true,
          message: 'Akun berhasil dibuat. Periksa inbox untuk verifikasi email.',
        };
      } catch (err) {
        return { ok: false, message: mapFirebaseAuthError(err) };
      }
    },
    []
  );

  const handleForgotPassword = useCallback(async (email: string) => {
    try {
      await sendPasswordReset(email);
      return {
        ok: true,
        message: 'Tautan reset kata sandi telah dikirim jika email terdaftar.',
      };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    }
  }, []);

  const handleUpdateDisplayName = useCallback(
    async (newName: string) => {
      if (!firebaseUser) return { ok: false, message: 'Tidak ada sesi akun aktif.' };
      try {
        const cleaned = await updateAccountDisplayName(firebaseUser, newName);
        setAccount((prev) => (prev ? { ...prev, displayName: cleaned } : prev));
        return { ok: true, message: 'Nama tampilan berhasil diperbarui.' };
      } catch (err) {
        return { ok: false, message: mapFirebaseAuthError(err) };
      }
    },
    [firebaseUser]
  );

  const handleUploadAvatar = useCallback(
    async (file: File) => {
      if (!firebaseUser) return { ok: false, message: 'Masuk terlebih dahulu untuk mengubah foto profil.' };
      if (!file.type.startsWith('image/')) {
        return { ok: false, message: 'Pilih file gambar (JPG, PNG, atau WebP).' };
      }
      if (file.size > 5 * 1024 * 1024) {
        return { ok: false, message: 'Ukuran foto maksimal 5 MB.' };
      }
      try {
        const avatarDataUrl = await compressAvatarFile(file);
        await saveLocalAvatar(firebaseUser.uid, avatarDataUrl);
        setLocalAvatarUrl(avatarDataUrl);
        return { ok: true, message: 'Foto profil disimpan di perangkat ini.' };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Gagal memproses foto profil.',
        };
      }
    },
    [firebaseUser]
  );

  const handleRemoveLocalAvatar = useCallback(async () => {
    if (!firebaseUser) return;
    await deleteLocalAvatar(firebaseUser.uid);
    setLocalAvatarUrl(null);
  }, [firebaseUser]);

  const handleChangePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!firebaseUser) return { ok: false, message: 'Tidak ada sesi akun aktif.' };
      try {
        await changeAccountPassword(firebaseUser, currentPassword, newPassword);
        return { ok: true, message: 'Kata sandi berhasil diperbarui.' };
      } catch (err) {
        return { ok: false, message: mapFirebaseAuthError(err) };
      }
    },
    [firebaseUser]
  );

  const handleDeleteAccount = useCallback(
    async (currentPassword?: string) => {
      if (!firebaseUser) return { ok: false, message: 'Tidak ada sesi akun aktif.' };
      const uid = firebaseUser.uid;
      try {
        await deleteUserAccount(firebaseUser, currentPassword);
        await deleteLocalAvatar(uid);
        setLocalAvatarUrl(null);
        setAccount(null);
        setFirebaseUser(null);
        setCloudSyncedIds(new Set());
        return { ok: true, message: 'Akun VexX AI telah dihapus.' };
      } catch (err) {
        return { ok: false, message: mapFirebaseAuthError(err) };
      }
    },
    [firebaseUser]
  );

  const handleLogout = useCallback(async () => {
    await logoutAccount();
    setAccount(null);
    setLocalAvatarUrl(null);
    setFirebaseUser(null);
    setCloudSyncedIds(new Set());
  }, []);

  const handleSyncLocalChats = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      return { ok: false, message: 'Verifikasi email akun terlebih dahulu untuk sinkronisasi cloud.' };
    }
    const localOnly = conversationsRef.current.filter((c) => !cloudSyncedIds.has(c.id));
    if (localOnly.length === 0) {
      return { ok: true, message: 'Semua percakapan sudah tersinkronisasi.' };
    }
    setSyncingCloud(true);
    try {
      await ensureUserProfileDoc(firebaseUser);
      const nextIds = new Set(cloudSyncedIds);
      for (const conv of localOnly.slice(0, 25)) {
        await upsertCloudConversation(firebaseUser.uid, conv);
        nextIds.add(conv.id);
      }
      setCloudSyncedIds(nextIds);
      return { ok: true, message: `${Math.min(localOnly.length, 25)} percakapan berhasil disinkronkan.` };
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        return {
          ok: false,
          message:
            'Cloud Firestore sedang offline sementara. Percakapan Anda tetap aman di penyimpanan lokal dan bisa disinkronkan saat koneksi pulih.',
        };
      }
      return { ok: false, message: 'Gagal menyinkronkan beberapa percakapan ke cloud.' };
    } finally {
      setSyncingCloud(false);
    }
  }, [cloudSyncedIds, firebaseUser]);

  const handleResendVerification = useCallback(async () => {
    if (!firebaseUser) return { ok: false, message: 'Tidak ada sesi akun aktif.' };
    try {
      await resendVerification(firebaseUser);
      return { ok: true, message: 'Email verifikasi telah dikirim ulang.' };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    }
  }, [firebaseUser]);

  const handleRefreshModels = useCallback(async () => {
    setModelsLoading(true);
    try {
      const data = await fetchAvailableModels();
      if (Array.isArray(data.models) && data.models.length > 0) {
        setModels(data.models);
      }
      setModelsSource(data.source);
      setModelsNote(data.note);
      setConnection((prev) => ({
        ...prev,
        configured: data.configured,
      }));
    } catch {
      setModelsNote('Gagal memuat ulang daftar model dari server.');
    } finally {
      setModelsLoading(false);
    }
  }, []);

  const handleSaveApiKey = useCallback(
    async (apiKey: string): Promise<{ ok: boolean; message?: string }> => {
      if (saveKeyInFlightRef.current) {
        return { ok: false, message: 'Proses penyimpanan API Key masih berjalan.' };
      }
      saveKeyInFlightRef.current = true;
      setConnection((prev) => ({ ...prev, saving: true }));
      try {
        const result = await saveGeminiKey(apiKey, preferences.model);
        if (result.saved && result.connected) {
          setCooldownUntil(null);
          setConnection({
            checked: true,
            configured: true,
            keySource: 'user',
            maskedKey: result.maskedKey ?? null,
            keyUpdatedAt: Date.now(),
            persistentStorageConfigured: result.persistentStorageConfigured,
            testing: false,
            saving: false,
            connected: true,
            httpStatus: result.status,
            latencyMs: result.latencyMs,
            lastTestedAt: result.lastTestedAt ?? Date.now(),
            activeModel: result.model || preferences.model,
            quotaStatus: result.quotaStatus ?? 'available',
            limitInfo: null,
            lastError: null,
            message: result.message || `Terhubung ke ${result.model || preferences.model}.`,
          });
          // Automatically discover available models with the newly validated key
          void handleRefreshModels();
          return { ok: true, message: result.message };
        }

        const isRateLimit =
          result.status === 429 ||
          result.code === 'RATE_LIMIT' ||
          result.code === 'LOCAL_RATE_LIMIT' ||
          Boolean(result.limitKind);
        const nextLimitInfo = isRateLimit
          ? {
              kind: (result.limitKind ??
                (result.code === 'LOCAL_RATE_LIMIT'
                  ? 'local_rate_limit'
                  : 'rate_limit')) as 'rate_limit' | 'quota_exceeded' | 'local_rate_limit',
              retryAfterSeconds: result.retryAfterSeconds ?? null,
              retryAt: result.retryAt ?? null,
              at: result.lastTestedAt ?? Date.now(),
            }
          : undefined;
        if (isRateLimit) {
          applyCooldown(result.retryAt, result.retryAfterSeconds, 3);
        }

        setConnection((prev) => ({
          ...prev,
          saving: false,
          connected: false,
          httpStatus: result.status,
          lastTestedAt: result.lastTestedAt ?? Date.now(),
          quotaStatus: isRateLimit ? 'limited' : (result.quotaStatus ?? prev.quotaStatus),
          limitInfo: isRateLimit ? nextLimitInfo ?? null : prev.limitInfo,
          lastError: {
            status: result.status ?? 400,
            code: result.code ?? 'INVALID_KEY',
            message: result.message || 'Gagal memvalidasi API Key.',
            hint: result.hint,
            retryAfterSeconds: result.retryAfterSeconds,
            retryAt: result.retryAt,
            limitKind: result.limitKind,
            at: result.lastTestedAt ?? Date.now(),
          },
          message: result.message || 'Gagal memvalidasi API Key.',
          hint: result.hint,
        }));
        return {
          ok: false,
          message: `${result.message || 'API Key tidak valid.'}${result.hint ? ` ${result.hint}` : ''}`,
        };
      } catch {
        setConnection((prev) => ({ ...prev, saving: false }));
        return {
          ok: false,
          message: 'Tidak dapat menghubungi server untuk menyimpan API Key.',
        };
      } finally {
        saveKeyInFlightRef.current = false;
      }
    },
    [applyCooldown, handleRefreshModels, preferences.model]
  );

  const handleRemoveApiKey = useCallback(async () => {
    setConnection((prev) => ({ ...prev, removing: true }));
    try {
      const status = await deleteGeminiKey();
      setCooldownUntil(null);
      setConnection({
        checked: true,
        configured: status.configured,
        keySource: status.keySource,
        maskedKey: status.maskedKey,
        keyUpdatedAt: status.keyUpdatedAt ?? null,
        persistentStorageConfigured: status.persistentStorageConfigured,
        testing: false,
        removing: false,
        connected: status.connectionState === 'connected' ? true : null,
        quotaStatus: status.quotaStatus,
        limitInfo: null,
        lastError: null,
        message: status.configured
          ? 'API Key pribadi dihapus. Kembali menggunakan server key.'
          : 'API Key pribadi telah dihapus dari sesi server.',
      });
      setModelsSource('curated');
    } catch {
      setConnection((prev) => ({ ...prev, removing: false }));
    }
  }, []);

  const handleTestConnection = useCallback(async () => {
    if (testInFlightRef.current || cooldownSeconds > 0) return;
    testInFlightRef.current = true;
    setConnection((prev) => ({ ...prev, testing: true }));
    try {
      const result = await testGeminiConnection(preferences.model);
      const isRateLimit =
        !result.connected &&
        (result.status === 429 ||
          result.code === 'RATE_LIMIT' ||
          result.code === 'LOCAL_RATE_LIMIT' ||
          Boolean(result.limitKind));
      const nextLimitInfo = isRateLimit
        ? {
            kind: (result.limitKind ??
              (result.code === 'LOCAL_RATE_LIMIT'
                ? 'local_rate_limit'
                : 'rate_limit')) as 'rate_limit' | 'quota_exceeded' | 'local_rate_limit',
            retryAfterSeconds: result.retryAfterSeconds ?? null,
            retryAt: result.retryAt ?? null,
            at: result.lastTestedAt ?? Date.now(),
          }
        : null;
      if (isRateLimit) {
        applyCooldown(result.retryAt, result.retryAfterSeconds, 3);
      }

      setConnection((prev) => ({
        ...prev,
        checked: true,
        configured: result.code !== 'NOT_CONFIGURED',
        keySource: result.keySource ?? prev.keySource,
        maskedKey: result.maskedKey ?? prev.maskedKey,
        testing: false,
        connected: result.connected,
        httpStatus: result.status,
        latencyMs: result.latencyMs,
        lastTestedAt: result.lastTestedAt ?? Date.now(),
        activeModel: result.model || preferences.model,
        quotaStatus: result.connected
          ? 'available'
          : isRateLimit
            ? 'limited'
            : (result.quotaStatus ?? prev.quotaStatus),
        limitInfo: result.connected ? null : isRateLimit ? nextLimitInfo : prev.limitInfo,
        lastError: result.connected
          ? null
          : {
              status: result.status ?? 500,
              code: result.code ?? 'TEST_FAILED',
              message: result.message || 'Gagal menguji koneksi ke Gemini.',
              hint: result.hint,
              retryAfterSeconds: result.retryAfterSeconds,
              retryAt: result.retryAt,
              limitKind: result.limitKind,
              at: result.lastTestedAt ?? Date.now(),
            },
        message: result.connected
          ? `Model ${result.model || preferences.model} siap digunakan.`
          : result.message || 'Gagal menguji koneksi ke Gemini.',
        hint: result.hint,
      }));
    } catch {
      setConnection((prev) => ({
        ...prev,
        testing: false,
        connected: false,
        httpStatus: 500,
        lastTestedAt: Date.now(),
        lastError: {
          status: 500,
          code: 'NETWORK_ERROR',
          message: 'Gagal menghubungi endpoint uji koneksi di server.',
          at: Date.now(),
        },
        message: 'Gagal menghubungi endpoint uji koneksi di server.',
      }));
    } finally {
      testInFlightRef.current = false;
    }
  }, [applyCooldown, cooldownSeconds, preferences.model]);

  const handleTestSpecificModel = useCallback(
    async (modelId: string) => {
      if (modelTestInFlightRef.current.has(modelId) || cooldownSeconds > 0) return;
      modelTestInFlightRef.current.add(modelId);
      setModelTestStates((prev) => ({
        ...prev,
        [modelId]: { testing: true },
      }));
      try {
        const result = await testGeminiConnection(modelId);
        const isRateLimit =
          !result.connected &&
          (result.status === 429 ||
            result.code === 'RATE_LIMIT' ||
            result.code === 'LOCAL_RATE_LIMIT' ||
            Boolean(result.limitKind));
        if (isRateLimit) {
          applyCooldown(result.retryAt, result.retryAfterSeconds, 3);
        }
        setModelTestStates((prev) => ({
          ...prev,
          [modelId]: {
            testing: false,
            ok: result.connected,
            latencyMs: result.latencyMs,
            message: result.connected
              ? 'Berhasil terhubung'
              : result.message || `Gagal (HTTP ${result.status ?? 500})`,
          },
        }));
      } catch {
        setModelTestStates((prev) => ({
          ...prev,
          [modelId]: {
            testing: false,
            ok: false,
            message: 'Gagal menghubungi server pengujian.',
          },
        }));
      } finally {
        modelTestInFlightRef.current.delete(modelId);
      }
    },
    [applyCooldown, cooldownSeconds]
  );

  const runAssistantStream = useCallback(
    async (conv: Conversation, historyForApi: ChatMessage[]) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const runId = ++streamRunIdRef.current;

      const assistantId = createId('msg');
      const placeholderAssistant: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        model: preferences.model,
      };

      const withPlaceholder: Conversation = {
        ...conv,
        messages: [...historyForApi, placeholderAssistant],
        updatedAt: Date.now(),
        model: preferences.model,
      };

      setActiveConversationId(conv.id);
      setActiveView('chat');
      persistConversation(withPlaceholder);

      const controller = new AbortController();
      abortRef.current = controller;
      setIsGenerating(true);

      const modeInstruction = ASSISTANT_MODES[conv.mode]?.systemInstruction || '';
      const presetInstruction =
        getSystemPromptPreset(preferences.systemPromptPresetId)?.instruction || '';
      const langInstruction =
        preferences.responseLanguage === 'id'
          ? 'Selalu jawab dalam Bahasa Indonesia.'
          : preferences.responseLanguage === 'en'
            ? 'Always respond in natural English.'
            : '';
      const combinedInstruction = [
        modeInstruction,
        presetInstruction,
        langInstruction,
        preferences.customInstruction.trim(),
      ]
        .filter(Boolean)
        .join('\n\n');

      let accumulatedText = '';
      const scheduleFlush = () => {
        if (rafFlushRef.current !== null) return;
        rafFlushRef.current = requestAnimationFrame(() => {
          rafFlushRef.current = null;
          if (streamRunIdRef.current !== runId) return;
          const updatedAssistant: ChatMessage = {
            ...placeholderAssistant,
            content: accumulatedText,
            retryNotice: null,
          };
          const updatedConv: Conversation = {
            ...withPlaceholder,
            messages: [...historyForApi, updatedAssistant],
            updatedAt: Date.now(),
          };
          setConversations((prev) =>
            prev.map((c) => (c.id === updatedConv.id ? updatedConv : c))
          );
          if (preferences.autoScroll && !userScrolledUpRef.current) {
            bottomAnchorRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
          }
        });
      };

      userScrolledUpRef.current = false;

      try {
        await streamGeminiChat({
          model: preferences.model,
          messages: historyForApi,
          systemInstruction: combinedInstruction || undefined,
          thinkingLevel: preferences.thinkingPreset,
          responseStyle: preferences.responseStyle,
          signal: controller.signal,
          onStatus: (statusNotice) => {
            if (streamRunIdRef.current !== runId) return;
            const retryingAssistant: ChatMessage = {
              ...placeholderAssistant,
              content: accumulatedText,
              retryNotice: statusNotice,
            };
            const updatedConv: Conversation = {
              ...withPlaceholder,
              messages: [...historyForApi, retryingAssistant],
              updatedAt: Date.now(),
            };
            setConversations((prev) =>
              prev.map((c) => (c.id === updatedConv.id ? updatedConv : c))
            );
          },
          onDelta: (chunk) => {
            if (streamRunIdRef.current !== runId) return;
            accumulatedText += chunk;
            scheduleFlush();
          },
          onError: (err) => {
            if (streamRunIdRef.current !== runId) return;
            const erroredAssistant: ChatMessage = {
              ...placeholderAssistant,
              content: accumulatedText,
              retryNotice: null,
              error: err,
            };
            const updatedConv: Conversation = {
              ...withPlaceholder,
              messages: [...historyForApi, erroredAssistant],
              updatedAt: Date.now(),
            };
            persistConversation(updatedConv);

            const isRateLimit =
              err.status === 429 ||
              err.code === 'RATE_LIMIT' ||
              err.code === 'LOCAL_RATE_LIMIT' ||
              Boolean(err.limitKind);
            const nextLimitInfo = isRateLimit
              ? {
                  kind: (err.limitKind ??
                    (err.code === 'LOCAL_RATE_LIMIT'
                      ? 'local_rate_limit'
                      : 'rate_limit')) as 'rate_limit' | 'quota_exceeded' | 'local_rate_limit',
                  retryAfterSeconds: err.retryAfterSeconds ?? null,
                  retryAt: err.retryAt ?? null,
                  attempts: err.attempts,
                  maxAttempts: err.maxAttempts,
                  at: Date.now(),
                }
              : null;
            if (isRateLimit) {
              applyCooldown(err.retryAt, err.retryAfterSeconds, 3);
            }

            setConnection((prev) => ({
              ...prev,
              quotaStatus: isRateLimit ? 'limited' : prev.quotaStatus,
              limitInfo: isRateLimit ? nextLimitInfo : prev.limitInfo,
              lastError: {
                status: err.status ?? 500,
                code: err.code,
                message: err.message,
                hint: err.hint,
                retryAfterSeconds: err.retryAfterSeconds,
                retryAt: err.retryAt,
                limitKind: err.limitKind,
                attempts: err.attempts,
                maxAttempts: err.maxAttempts,
                at: Date.now(),
              },
            }));
          },
          onDone: ({ aborted, receivedText }) => {
            const finalAssistant: ChatMessage = {
              ...placeholderAssistant,
              content: accumulatedText,
              retryNotice: null,
              stopped: aborted && !receivedText,
            };
            const updatedConv: Conversation = {
              ...withPlaceholder,
              messages: [...historyForApi, finalAssistant],
              updatedAt: Date.now(),
            };
            persistConversation(updatedConv);
            if (streamRunIdRef.current === runId && accumulatedText) {
              setConnection((prev) => ({
                ...prev,
                connected: true,
                quotaStatus: 'available',
                limitInfo: null,
                lastError: null,
              }));
            }
          },
        });
      } catch (err) {
        if (streamRunIdRef.current === runId) {
          const erroredAssistant: ChatMessage = {
            ...placeholderAssistant,
            content: accumulatedText,
            retryNotice: null,
            error: {
              code: 'CLIENT_ERROR',
              message: 'Terjadi kesalahan saat memproses respons.',
              hint: err instanceof Error ? err.message : 'Klik Coba lagi untuk mengulang.',
            },
          };
          persistConversation({
            ...withPlaceholder,
            messages: [...historyForApi, erroredAssistant],
            updatedAt: Date.now(),
          });
        }
      } finally {
        if (streamRunIdRef.current === runId) {
          abortRef.current = null;
          inFlightRef.current = false;
          setIsGenerating(false);
        }
      }
    },
    [applyCooldown, persistConversation, preferences]
  );

  const handleSendMessage = useCallback(
    async (overridePrompt?: string, overrideMode?: AssistantModeId) => {
      if (isGenerating || inFlightRef.current || isGeneratingImage || imageInFlightRef.current || cooldownSeconds > 0) {
        return;
      }
      const text = (overridePrompt ?? input).trim();
      const atts = overridePrompt !== undefined ? [] : pendingAttachments;
      if (!text && atts.length === 0) return;

      stopSpeech();
      if (overridePrompt === undefined) {
        setInput('');
        setPendingAttachments([]);
      }

      const userMsg: ChatMessage = {
        id: createId('msg'),
        role: 'user',
        content: text,
        attachments: atts.length > 0 ? atts : undefined,
        createdAt: Date.now(),
      };

      const targetMode = overrideMode ?? activeModeId;
      const existing =
        overrideMode === undefined && activeConversationId
          ? conversationsRef.current.find((c) => c.id === activeConversationId) ?? null
          : null;

      const conv: Conversation = existing
        ? {
            ...existing,
            messages: [...existing.messages, userMsg],
            updatedAt: Date.now(),
          }
        : {
            id: createId('chat'),
            title: generateConversationTitle(text, atts.length > 0),
            mode: targetMode,
            messages: [userMsg],
            createdAt: Date.now(),
            updatedAt: Date.now(),
            model: preferences.model,
          };

      await runAssistantStream(conv, conv.messages);
    },
    [
      activeConversationId,
      activeModeId,
      cooldownSeconds,
      input,
      isGenerating,
      isGeneratingImage,
      pendingAttachments,
      preferences.model,
      runAssistantStream,
      stopSpeech,
    ]
  );

  const executeImageGeneration = useCallback(
    async (
      conv: Conversation,
      messagesBefore: ChatMessage[],
      promptText: string,
      opts: { model: string; aspectRatio: string; quality?: string }
    ) => {
      if (imageInFlightRef.current) return;
      imageInFlightRef.current = true;

      const assistantId = createId('msg');
      const placeholderAssistant: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        model: opts.model,
        messageKind: 'image',
        imagePrompt: promptText,
        imageAspectRatio: opts.aspectRatio,
        imageQuality: opts.model === 'gemini-nano-banana-3' ? opts.quality || '1K' : undefined,
      };

      const withPlaceholder: Conversation = {
        ...conv,
        messages: [...messagesBefore, placeholderAssistant],
        updatedAt: Date.now(),
      };

      setActiveConversationId(conv.id);
      setActiveView('chat');
      setGeneratingImageMessageId(assistantId);
      setIsGeneratingImage(true);
      persistConversation(withPlaceholder, false);

      try {
        const res = await generateGeminiImage({
          prompt: promptText,
          aspectRatio: opts.aspectRatio,
          model: opts.model,
          quality: opts.model === 'gemini-nano-banana-3' ? opts.quality || '1K' : undefined,
        });

        if (!res.ok || !res.imageDataUrl) {
          const isRateLimit =
            res.status === 429 ||
            res.code === 'RATE_LIMIT' ||
            res.code === 'LOCAL_RATE_LIMIT' ||
            Boolean(res.limitKind);
          const nextLimitInfo = isRateLimit
            ? {
                kind: (res.limitKind ??
                  (res.code === 'LOCAL_RATE_LIMIT'
                    ? 'local_rate_limit'
                    : 'rate_limit')) as 'rate_limit' | 'quota_exceeded' | 'local_rate_limit',
                retryAfterSeconds: res.retryAfterSeconds ?? null,
                retryAt: res.retryAt ?? null,
                attempts: res.attempts,
                maxAttempts: res.maxAttempts,
                at: Date.now(),
              }
            : null;
          if (isRateLimit) {
            applyCooldown(res.retryAt, res.retryAfterSeconds, 3);
          }

          const erroredAssistant: ChatMessage = {
            ...placeholderAssistant,
            error: {
              status: res.status,
              code: res.code || 'IMAGE_GEN_FAILED',
              message: res.message || 'Gagal membuat gambar dengan Gemini Image API.',
              hint:
                res.hint ||
                (isRateLimit
                  ? 'Tunggu beberapa saat sesuai jeda di atas. VexX AI tidak mengganti API Key maupun model secara otomatis.'
                  : 'Pastikan API Key Google AI Studio Anda memiliki billing/kuota aktif untuk model pembuatan gambar.'),
              retryAfterSeconds: res.retryAfterSeconds,
              retryAt: res.retryAt,
              limitKind: res.limitKind,
              attempts: res.attempts,
              maxAttempts: res.maxAttempts,
            },
          };
          persistConversation({
            ...withPlaceholder,
            messages: [...messagesBefore, erroredAssistant],
            updatedAt: Date.now(),
          });
          setConnection((prev) => ({
            ...prev,
            quotaStatus: isRateLimit ? 'limited' : prev.quotaStatus,
            limitInfo: isRateLimit ? nextLimitInfo : prev.limitInfo,
            lastError: {
              status: res.status ?? 500,
              code: res.code || 'IMAGE_GEN_FAILED',
              message: res.message || 'Gagal membuat gambar.',
              hint: res.hint,
              retryAfterSeconds: res.retryAfterSeconds,
              retryAt: res.retryAt,
              limitKind: res.limitKind,
              attempts: res.attempts,
              maxAttempts: res.maxAttempts,
              at: Date.now(),
            },
          }));
          return;
        }

        const resolvedModel = res.model || opts.model;
        const resolvedRatio = res.aspectRatio || opts.aspectRatio;
        const resolvedQuality =
          resolvedModel === 'gemini-nano-banana-3' ? res.quality || opts.quality || '1K' : undefined;
        const resolvedMime = res.mimeType || 'image/png';

        const finishedAssistant: ChatMessage = {
          ...placeholderAssistant,
          model: resolvedModel,
          generatedImage: {
            prompt: promptText,
            model: resolvedModel,
            aspectRatio: resolvedRatio,
            quality: resolvedQuality,
            mimeType: resolvedMime,
            imageDataUrl: res.imageDataUrl,
            latencyMs: res.latencyMs,
          },
        };

        persistConversation({
          ...withPlaceholder,
          messages: [...messagesBefore, finishedAssistant],
          updatedAt: Date.now(),
        });

        // Mirror generated image into AI Image Studio history in IndexedDB
        void saveGeneratedImage({
          id: createId('img'),
          prompt: promptText,
          model: resolvedModel,
          aspectRatio: resolvedRatio,
          quality: resolvedQuality || 'Standard',
          mimeType: resolvedMime,
          imageDataUrl: res.imageDataUrl,
          createdAt: Date.now(),
          latencyMs: res.latencyMs,
        });

        setConnection((prev) => ({
          ...prev,
          connected: true,
          quotaStatus: 'available',
          limitInfo: null,
          lastError: null,
        }));
      } catch {
        const erroredAssistant: ChatMessage = {
          ...placeholderAssistant,
          error: {
            status: 500,
            code: 'NETWORK_ERROR',
            message: 'Gagal menghubungi server generasi gambar VexX AI.',
            hint: 'Periksa koneksi internet Anda lalu klik Regenerate.',
          },
        };
        persistConversation({
          ...withPlaceholder,
          messages: [...messagesBefore, erroredAssistant],
          updatedAt: Date.now(),
        });
      } finally {
        imageInFlightRef.current = false;
        setIsGeneratingImage(false);
        setGeneratingImageMessageId(null);
      }
    },
    [applyCooldown, persistConversation]
  );

  const handleCreateImageInChat = useCallback(async () => {
    if (isGenerating || inFlightRef.current || isGeneratingImage || imageInFlightRef.current || cooldownSeconds > 0) {
      return;
    }
    const text = input.trim();
    if (!text) return;

    stopSpeech();
    setInput('');

    const userMsg: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      content: text,
      createdAt: Date.now(),
      messageKind: 'image',
      imagePrompt: text,
      imageAspectRatio: imageAspectRatio,
    };

    const existing = activeConversationId
      ? conversationsRef.current.find((c) => c.id === activeConversationId) ?? null
      : null;

    const conv: Conversation = existing
      ? {
          ...existing,
          messages: [...existing.messages, userMsg],
          updatedAt: Date.now(),
        }
      : {
          id: createId('chat'),
          title: generateConversationTitle(`Gambar: ${text}`, false),
          mode: activeModeId,
          messages: [userMsg],
          createdAt: Date.now(),
          updatedAt: Date.now(),
          model: preferences.model,
        };

    await executeImageGeneration(conv, conv.messages, text, {
      model: imageModel,
      aspectRatio: imageAspectRatio,
      quality: imageQuality,
    });
  }, [
    activeConversationId,
    activeModeId,
    cooldownSeconds,
    executeImageGeneration,
    imageAspectRatio,
    imageModel,
    imageQuality,
    input,
    isGenerating,
    isGeneratingImage,
    preferences.model,
    stopSpeech,
  ]);

  const handleRegenerateImageInChat = useCallback(
    (targetMessage: ChatMessage) => {
      if (!activeConversation || isGenerating || inFlightRef.current || isGeneratingImage || imageInFlightRef.current || cooldownSeconds > 0) {
        return;
      }
      const promptText = (targetMessage.generatedImage?.prompt || targetMessage.imagePrompt || '').trim();
      if (!promptText) return;
      const idx = activeConversation.messages.findIndex((m) => m.id === targetMessage.id);
      const messagesBefore =
        idx >= 0
          ? activeConversation.messages.filter((m) => m.id !== targetMessage.id)
          : activeConversation.messages;

      stopSpeech();
      void executeImageGeneration(activeConversation, messagesBefore, promptText, {
        model: targetMessage.generatedImage?.model || targetMessage.model || imageModel,
        aspectRatio:
          targetMessage.generatedImage?.aspectRatio || targetMessage.imageAspectRatio || imageAspectRatio,
        quality:
          targetMessage.generatedImage?.quality || targetMessage.imageQuality || imageQuality,
      });
    },
    [
      activeConversation,
      cooldownSeconds,
      executeImageGeneration,
      imageAspectRatio,
      imageModel,
      imageQuality,
      isGenerating,
      isGeneratingImage,
      stopSpeech,
    ]
  );

  const handleRegenerate = useCallback(() => {
    if (!activeConversation || isGenerating || inFlightRef.current || isGeneratingImage || imageInFlightRef.current || cooldownSeconds > 0) {
      return;
    }
    const msgs = [...activeConversation.messages];
    if (msgs.length === 0) return;
    // Drop trailing assistant reply or error
    while (msgs.length > 0 && msgs[msgs.length - 1].role === 'assistant') {
      msgs.pop();
    }
    if (msgs.length === 0) return;
    stopSpeech();
    void runAssistantStream(activeConversation, msgs);
  }, [activeConversation, cooldownSeconds, isGenerating, isGeneratingImage, runAssistantStream, stopSpeech]);

  const handleEditUserMessage = useCallback(
    (messageId: string, newText: string) => {
      if (!activeConversation || isGenerating || inFlightRef.current || cooldownSeconds > 0) return;
      const idx = activeConversation.messages.findIndex((m) => m.id === messageId);
      if (idx === -1) return;
      const kept = activeConversation.messages.slice(0, idx);
      const edited: ChatMessage = {
        ...activeConversation.messages[idx],
        content: newText,
        createdAt: Date.now(),
      };
      stopSpeech();
      void runAssistantStream(activeConversation, [...kept, edited]);
    },
    [activeConversation, cooldownSeconds, isGenerating, runAssistantStream, stopSpeech]
  );

  const showTtsNotice = useCallback((msg: string) => {
    setTtsNotice(msg);
    window.setTimeout(() => {
      setTtsNotice((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  const playWithBrowserSpeech = useCallback(
    (messageId: string, plainText: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeakingMessageId(null);
        setSpeechStatus('idle');
        showTtsNotice('Pemutar suara tidak didukung di browser ini.');
        return;
      }
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(plainText);
      utterance.lang = preferences.voiceLanguage || 'id-ID';
      utterance.rate = Math.min(2, Math.max(0.5, preferences.voiceRate || 1));
      utterance.onend = () => {
        setSpeakingMessageId(null);
        setSpeechStatus('idle');
      };
      utterance.onerror = () => {
        setSpeakingMessageId(null);
        setSpeechStatus('idle');
      };
      setSpeakingMessageId(messageId);
      setSpeechStatus('playing');
      synth.speak(utterance);
    },
    [preferences.voiceLanguage, preferences.voiceRate, showTtsNotice]
  );

  const playAudioDataUrl = useCallback(
    (messageId: string, dataUrl: string) => {
      const audio = new Audio(dataUrl);
      audio.playbackRate = Math.min(2, Math.max(0.5, preferences.voiceRate || 1));
      audio.onended = () => {
        if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
        setSpeakingMessageId(null);
        setSpeechStatus('idle');
      };
      audio.onerror = () => {
        if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
        setSpeakingMessageId(null);
        setSpeechStatus('idle');
      };
      ttsAudioRef.current = audio;
      setSpeakingMessageId(messageId);
      setSpeechStatus('playing');
      void audio.play().catch(() => {
        if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
        setSpeakingMessageId(null);
        setSpeechStatus('idle');
      });
    },
    [preferences.voiceRate]
  );

  const handleToggleSpeak = useCallback(
    (message: ChatMessage) => {
      // Toggle pause / resume for currently active playback
      if (speakingMessageId === message.id) {
        if (ttsAudioRef.current) {
          if (speechStatus === 'paused') {
            ttsAudioRef.current.playbackRate = Math.min(2, Math.max(0.5, preferences.voiceRate || 1));
            void ttsAudioRef.current.play().catch(() => {});
            setSpeechStatus('playing');
            return;
          }
          if (speechStatus === 'playing') {
            ttsAudioRef.current.pause();
            setSpeechStatus('paused');
            return;
          }
        }
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          const synth = window.speechSynthesis;
          if (synth.paused || speechStatus === 'paused') {
            synth.resume();
            setSpeechStatus('playing');
            return;
          }
          if (synth.speaking || speechStatus === 'playing') {
            synth.pause();
            setSpeechStatus('paused');
            return;
          }
        }
        if (speechStatus === 'loading') {
          stopSpeech();
          return;
        }
      }

      stopSpeech();
      const plain = markdownToPlainText(message.content);
      if (!plain) return;

      const voice = preferences.voiceName ?? 'Kore';
      const language = preferences.voiceLanguage || 'id-ID';
      const cacheKey = `${message.id}:${voice}:${language}`;
      const cachedUrl = ttsCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        playAudioDataUrl(message.id, cachedUrl);
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setSpeakingMessageId(message.id);
      setSpeechStatus('loading');

      void synthesizeGeminiTts({
        text: plain,
        voice,
        language,
        signal: controller.signal,
      }).then((result) => {
        if (controller.signal.aborted) return;
        ttsAbortRef.current = null;

        if (result.ok) {
          const dataUrl = `data:${result.mimeType};base64,${result.audioBase64}`;
          if (ttsCacheRef.current.size >= 15) {
            const oldestKey = ttsCacheRef.current.keys().next().value;
            if (oldestKey) ttsCacheRef.current.delete(oldestKey);
          }
          ttsCacheRef.current.set(cacheKey, dataUrl);
          playAudioDataUrl(message.id, dataUrl);
          return;
        }

        // Graceful fallback to browser speechSynthesis when Gemini TTS fails or quota is exhausted
        showTtsNotice(
          result.status === 429
            ? 'Kuota suara Gemini habis. Beralih otomatis ke suara browser.'
            : 'Suara Gemini belum tersedia. Beralih otomatis ke suara browser.'
        );
        playWithBrowserSpeech(message.id, plain);
      });
    },
    [
      playAudioDataUrl,
      playWithBrowserSpeech,
      preferences.voiceLanguage,
      preferences.voiceName,
      preferences.voiceRate,
      showTtsNotice,
      speakingMessageId,
      speechStatus,
      stopSpeech,
    ]
  );

  const handleUseExplorePrompt = useCallback(
    (mode: AssistantModeId, prompt: string) => {
      void handleSendMessage(prompt, mode);
    },
    [handleSendMessage]
  );

  const handleOpenMode = useCallback(
    (mode: AssistantModeId) => {
      handleNewChat(mode);
    },
    [handleNewChat]
  );

  const showChatShell = isChatLikeView(activeView);
  const hasMessages = Boolean(activeConversation && activeConversation.messages.length > 0);
  const showProminentMoon = showChatShell && !hasMessages;

  const activeModelMeta =
    models.find((m) => m.id === preferences.model) ?? models[0];

  const headerTitle = useMemo(() => {
    if (activeView === 'api-center') return 'API Key Center';
    if (activeView === 'image-studio') return 'AI Image Studio';
    if (activeView === 'settings') return 'Settings';
    if (activeView === 'explore') return 'Explore AI';
    if (activeView === 'recent') return 'Recent Chats';
    if (activeView === 'about') return 'About VexX AI';
    if (activeConversation) return activeConversation.title;
    return activeMode.title;
  }, [activeView, activeConversation, activeMode.title]);

  const effectiveAvatar = localAvatarUrl || account?.photoURL || null;

  const lastAssistantId = useMemo(() => {
    if (!activeConversation) return null;
    for (let i = activeConversation.messages.length - 1; i >= 0; i--) {
      if (activeConversation.messages[i].role === 'assistant') {
        return activeConversation.messages[i].id;
      }
    }
    return null;
  }, [activeConversation]);

  const pendingDeleteConversation = useMemo(
    () => (pendingDeleteId ? conversations.find((c) => c.id === pendingDeleteId) ?? null : null),
    [conversations, pendingDeleteId]
  );

  const handleEscapeShortcut = useCallback(() => {
    if (pendingDeleteId) {
      setPendingDeleteId(null);
      return;
    }
    if (shortcutsModalOpen) {
      setShortcutsModalOpen(false);
      return;
    }
    if (accountModalOpen) {
      setAccountModalOpen(false);
      return;
    }
    if (sidebarOpen) {
      setSidebarOpen(false);
    }
  }, [accountModalOpen, pendingDeleteId, shortcutsModalOpen, sidebarOpen]);

  useGlobalShortcuts({
    onNewChat: () => handleNewChat('general'),
    onToggleShortcutsModal: () => setShortcutsModalOpen((v) => !v),
    onEscape: handleEscapeShortcut,
  });

  const sidebarCollapsed = Boolean(preferences.sidebarCollapsed);

  return (
    <div className="vx-surface-bg vx-text flex h-[100dvh] w-full overflow-hidden">
      {showSplash && <SplashIntro onFinish={() => setShowSplash(false)} />}

      <Sidebar
        open={sidebarOpen}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => updatePreferences({ sidebarCollapsed: !sidebarCollapsed })}
        onClose={() => setSidebarOpen(false)}
        activeView={activeView}
        activeConversationId={activeConversationId}
        conversations={conversations}
        onNavigate={handleNavigate}
        onNewChat={() => handleNewChat('general')}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onTogglePinConversation={handleTogglePin}
        onDeleteConversation={handleRequestDeleteConversation}
        apiConfigured={connection.configured}
        account={account}
        localAvatarUrl={localAvatarUrl}
        onOpenAccount={() => setAccountModalOpen(true)}
      />

      {/* Main Content Workspace */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <MoonBackdrop
          backgroundId={preferences.moonBackground}
          theme={preferences.theme}
          showParticles={preferences.showParticles}
          prominent={showProminentMoon}
        />

        <ChatHeader
          activeView={activeView}
          showChatShell={showChatShell}
          hasMessages={hasMessages}
          headerTitle={headerTitle}
          activeModeShortTitle={activeMode.shortTitle}
          activeModelName={activeModelMeta.name}
          activeConversation={activeConversation}
          sidebarCollapsed={sidebarCollapsed}
          onOpenMobileSidebar={() => setSidebarOpen(true)}
          onToggleDesktopSidebar={() => updatePreferences({ sidebarCollapsed: !sidebarCollapsed })}
          onNewChat={() => handleNewChat(showChatShell ? activeModeId : 'general')}
          onNavigateSettings={() => handleNavigate('settings')}
          onTogglePin={handleTogglePin}
          onExportConversation={handleExportConversation}
          onOpenShortcuts={() => setShortcutsModalOpen(true)}
          rateLimitQuota={rateLimitQuota}
          rateLimitResetSeconds={rateLimitResetSeconds}
          account={account}
          effectiveAvatar={effectiveAvatar}
          onOpenAccount={() => setAccountModalOpen(true)}
        />

        {/* View Content */}
        <main className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
          {activeView === 'explore' && (
            <div className="flex-1 overflow-y-auto">
              <ExploreView
                onOpenMode={handleOpenMode}
                onUsePrompt={handleUseExplorePrompt}
                onNavigateView={handleNavigate}
              />
            </div>
          )}

          {activeView === 'image-studio' && (
            <div className="flex-1 overflow-y-auto">
              <ImageStudioView
                connection={connection}
                onOpenApiCenter={() => handleNavigate('api-center')}
                onOpenImageAnalysis={() => handleNewChat('image')}
              />
            </div>
          )}

          {activeView === 'recent' && (
            <div className="flex-1 overflow-y-auto">
              <RecentChatsView
                conversations={conversations}
                onSelectConversation={handleSelectConversation}
                onRenameConversation={handleRenameConversation}
                onTogglePinConversation={handleTogglePin}
                onExportConversation={handleExportConversation}
                onDeleteConversation={handleRequestDeleteConversation}
                onNewChat={() => handleNewChat('general')}
              />
            </div>
          )}

          {activeView === 'api-center' && (
            <div className="flex-1 overflow-y-auto">
              <ApiKeyCenterView
                models={models}
                activeModelId={preferences.model}
                modelsSource={modelsSource}
                modelsNote={modelsNote}
                modelsLoading={modelsLoading}
                modelTestStates={modelTestStates}
                connection={connection}
                cooldownSeconds={cooldownSeconds}
                onSelectModel={(modelId) => updatePreferences({ model: modelId })}
                onTestModel={(modelId) => void handleTestSpecificModel(modelId)}
                onSaveKey={handleSaveApiKey}
                onRemoveKey={handleRemoveApiKey}
                onTestConnection={() => void handleTestConnection()}
                onRefreshModels={() => void handleRefreshModels()}
                onOpenChat={() => handleNewChat('general')}
              />
            </div>
          )}

          {activeView === 'settings' && (
            <div className="flex-1 overflow-y-auto">
              <SettingsView
                preferences={preferences}
                onUpdatePreferences={updatePreferences}
                models={models}
                connection={connection}
                rateLimitQuota={rateLimitQuota}
                rateLimitResetSeconds={rateLimitResetSeconds}
                onSaveKey={handleSaveApiKey}
                onRemoveKey={handleRemoveApiKey}
                onTestConnection={() => void handleTestConnection()}
                conversationCount={conversations.length}
                onClearHistory={handleClearHistory}
                onOpenApiCenter={() => handleNavigate('api-center')}
                onOpenAbout={() => handleNavigate('about')}
                onOpenAccount={() => setAccountModalOpen(true)}
              />
            </div>
          )}

          {activeView === 'about' && (
            <div className="flex-1 overflow-y-auto">
              <AboutView
                onStartChat={() => handleNewChat('general')}
                onOpenSettings={() => handleNavigate('settings')}
              />
            </div>
          )}

          {showChatShell && (
            <>
              <div
                ref={chatScrollRef}
                onScroll={handleChatScroll}
                className="flex-1 overflow-y-auto"
              >
                {!hasMessages ? (
                  /* Home / Empty Mode Screen */
                  <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center px-4 py-5 sm:px-6 sm:py-12">
                    <HeroMoonOrb
                      backgroundId={preferences.moonBackground}
                      theme={preferences.theme}
                    />

                    <div className="animate-fade-up mt-5 text-center sm:mt-7">
                      <h1 className="font-display vx-text text-[26px] font-semibold tracking-tight text-balance sm:text-4xl lg:text-[42px]">
                        {activeModeId === 'general' ? (
                          <>
                            Hello, Welcome to{' '}
                            <span className="vx-silver-text">VexX AI</span>
                          </>
                        ) : (
                          activeMode.title
                        )}
                      </h1>
                      <p className="vx-text-muted mx-auto mt-2 max-w-xl text-sm leading-relaxed sm:mt-2.5 sm:text-base">
                        {activeMode.subtitle}
                      </p>
                    </div>

                    {/* Quick Prompts */}
                    <div className="mt-6 grid w-full grid-cols-1 gap-2 sm:mt-8 sm:grid-cols-2 sm:gap-2.5">
                      {activeMode.prompts.map((item) => (
                        <button
                          key={item.title}
                          type="button"
                          onClick={() => void handleSendMessage(item.text, activeModeId)}
                          className="vx-glass vx-border group rounded-2xl border px-3.5 py-3 text-left transition-all duration-150 hover:border-silver/45 active:scale-[0.99] sm:p-4"
                        >
                          <p className="font-display vx-text text-sm font-semibold">
                            {item.title}
                          </p>
                          <p className="vx-text-muted mt-0.5 line-clamp-2 text-xs leading-relaxed sm:mt-1">
                            {item.text}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  /* Active Conversation Stream */
                  <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-5 sm:space-y-5 sm:px-6 sm:py-7">
                    {activeConversation?.messages.map((msg) => (
                      <ChatMessageItem
                        key={msg.id}
                        message={msg}
                        theme={preferences.theme}
                        fontSizeClass={fontSizeClass}
                        isStreaming={
                          (isGenerating && msg.id === lastAssistantId && msg.messageKind !== 'image') ||
                          (isGeneratingImage && msg.id === generatingImageMessageId)
                        }
                        isLastAssistant={msg.id === lastAssistantId}
                        cooldownSeconds={cooldownSeconds}
                        speechState={speakingMessageId === msg.id ? speechStatus : 'idle'}
                        onRegenerate={handleRegenerate}
                        onRegenerateImage={handleRegenerateImageInChat}
                        onEditUserMessage={handleEditUserMessage}
                        onToggleSpeak={handleToggleSpeak}
                        onStopSpeak={stopSpeech}
                        onRetryError={
                          msg.messageKind !== 'image' &&
                          (msg.error || (!msg.content && msg.id === lastAssistantId))
                            ? handleRegenerate
                            : undefined
                        }
                      />
                    ))}
                    <div ref={bottomAnchorRef} className="h-2" />
                  </div>
                )}
              </div>

              {hasMessages && showScrollToBottom && (
                <div className="pointer-events-none relative z-20 flex justify-center">
                  <button
                    type="button"
                    onClick={handleJumpToBottom}
                    aria-label="Scroll ke bawah"
                    className="vx-glass-strong vx-border-strong vx-text pointer-events-auto absolute -top-14 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-xs font-semibold shadow-lg transition-transform hover:scale-[1.03] active:scale-95"
                  >
                    <ArrowDown className="h-4 w-4" />
                    <span>Ke bawah</span>
                  </button>
                </div>
              )}

              {/* Anchored Floating Liquid Glass Composer */}
              <div className="pb-safe relative z-20 shrink-0 px-3 pt-2 sm:px-5 sm:pt-3">
                <ChatComposer
                  value={input}
                  onChange={setInput}
                  attachments={pendingAttachments}
                  onAddAttachments={(items) =>
                    setPendingAttachments((prev) => [...prev, ...items])
                  }
                  onRemoveAttachment={(id) =>
                    setPendingAttachments((prev) => prev.filter((item) => item.id !== id))
                  }
                  onSend={() => void handleSendMessage()}
                  onCreateImage={() => void handleCreateImageInChat()}
                  onStop={handleStopGenerating}
                  isGenerating={isGenerating}
                  isGeneratingImage={isGeneratingImage}
                  cooldownSeconds={cooldownSeconds}
                  composerMode={composerMode}
                  onChangeComposerMode={setComposerMode}
                  imageModel={imageModel}
                  onChangeImageModel={setImageModel}
                  imageAspectRatio={imageAspectRatio}
                  onChangeImageAspectRatio={setImageAspectRatio}
                  imageQuality={imageQuality}
                  onChangeImageQuality={setImageQuality}
                  placeholder={activeMode.placeholder}
                  voiceLanguage={preferences.voiceLanguage}
                  responseStyle={preferences.responseStyle}
                  onChangeResponseStyle={(style) =>
                    updatePreferences({ responseStyle: style })
                  }
                />
              </div>
            </>
          )}
        </main>
      </div>

      <AccountAuthModal
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        account={account}
        localAvatarUrl={localAvatarUrl}
        authLoading={!authReady}
        syncing={syncingCloud}
        localGuestCount={conversations.filter((c) => !cloudSyncedIds.has(c.id)).length}
        onGoogleLogin={handleGoogleLogin}
        onEmailLogin={handleEmailLogin}
        onEmailRegister={handleEmailRegister}
        onForgotPassword={handleForgotPassword}
        onUpdateDisplayName={handleUpdateDisplayName}
        onUploadAvatar={handleUploadAvatar}
        onRemoveLocalAvatar={handleRemoveLocalAvatar}
        onChangePassword={handleChangePassword}
        onDeleteAccount={handleDeleteAccount}
        onLogout={handleLogout}
        onSyncLocalChats={handleSyncLocalChats}
        onResendVerification={handleResendVerification}
      />

      <ConfirmDeleteModal
        open={Boolean(pendingDeleteConversation)}
        title="Hapus percakapan ini?"
        description={
          pendingDeleteConversation
            ? `Percakapan "${pendingDeleteConversation.title}" akan dihapus permanen dari perangkat ini${
                cloudSyncedIds.has(pendingDeleteConversation.id) ? ' dan sinkronisasi cloud Anda' : ''
              }.`
            : ''
        }
        confirmLabel="Hapus Percakapan"
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={handleConfirmDeleteConversation}
      />

      <ShortcutsModal
        open={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
      />

      {ttsNotice && (
        <div
          role="status"
          aria-live="polite"
          className="vx-glass vx-border vx-text fixed bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-xl border px-4 py-2 text-xs shadow-lg backdrop-blur-xl"
        >
          {ttsNotice}
        </div>
      )}
    </div>
  );
}
