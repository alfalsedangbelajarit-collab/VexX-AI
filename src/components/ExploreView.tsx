import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Code2,
  FileText,
  Image as ImageIcon,
  Languages,
  Lightbulb,
  PenTool,
  Wand2,
} from 'lucide-react';
import type { AssistantModeId, NavView } from '../types/vexx';
import { EXPLORE_ASSISTANTS } from '../utils/config';

interface ExploreViewProps {
  onOpenMode: (mode: AssistantModeId) => void;
  onUsePrompt: (mode: AssistantModeId, prompt: string) => void;
  onNavigateView: (view: NavView) => void;
}

const MODE_ICON_MAP: Record<string, typeof Code2> = {
  coding: Code2,
  study: BookOpen,
  writing: PenTool,
  translator: Languages,
  document: FileText,
  image: ImageIcon,
  brainstorm: Lightbulb,
};

export function ExploreView({ onOpenMode, onUsePrompt, onNavigateView }: ExploreViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');

  const categories = useMemo(() => {
    const unique = Array.from(new Set(EXPLORE_ASSISTANTS.map((item) => item.category)));
    return ['Semua', ...unique];
  }, []);

  const visibleItems = useMemo(() => {
    if (selectedCategory === 'Semua') return EXPLORE_ASSISTANTS;
    return EXPLORE_ASSISTANTS.filter((item) => item.category === selectedCategory);
  }, [selectedCategory]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-16 sm:px-6 sm:py-10">
      <div className="max-w-2xl">
        <h1 className="font-display vx-text text-2xl font-semibold tracking-tight sm:text-3xl">
          Explore AI
        </h1>
        <p className="vx-text-muted mt-2 text-sm leading-relaxed sm:text-[15px]">
          Tujuh asisten spesialis VexX AI dengan instruksi sistem yang dirancang sesuai kebutuhan Anda.
        </p>
      </div>

      {/* Interactive category filter controls */}
      <div
        role="tablist"
        aria-label="Filter kategori Explore AI"
        className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        {categories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[38px] shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'vx-primary-btn'
                  : 'vx-text-muted hover:vx-text vx-border border hover:bg-black/5 dark:hover:bg-white/[0.04]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* 7 Specialist Assistant Cards */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visibleItems.map((item) => {
          const Icon = MODE_ICON_MAP[item.mode] ?? Lightbulb;
          return (
            <article
              key={item.id}
              className="vx-glass vx-border flex h-full flex-col justify-between rounded-2xl border p-5 transition-colors hover:border-silver/40"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="vx-border flex h-10 w-10 items-center justify-center rounded-xl border bg-black/[0.04] dark:bg-white/[0.05]">
                    <Icon className="vx-text h-4.5 w-4.5" />
                  </div>
                  <span className="vx-text-subtle text-xs">{item.category}</span>
                </div>

                <h2 className="font-display vx-text mt-4 text-base font-semibold leading-snug">
                  {item.title}
                </h2>
                <p className="vx-text-muted mt-1.5 text-[13.5px] leading-relaxed">
                  {item.description}
                </p>
                <p className="vx-text-subtle mt-3 text-xs">
                  {item.capabilities.join(' · ')}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenMode(item.mode)}
                  className="vx-primary-btn inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap"
                >
                  <span>Buka Asisten</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onUsePrompt(item.mode, item.samplePrompt)}
                  className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[38px] items-center justify-center rounded-xl border px-3 text-xs font-medium whitespace-nowrap transition-colors"
                >
                  Contoh
                </button>
                {item.actionView && (
                  <button
                    type="button"
                    onClick={() => onNavigateView(item.actionView!)}
                    className="vx-border vx-text hover:border-silver/50 inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border bg-black/[0.03] px-3 text-xs font-medium whitespace-nowrap transition-colors dark:bg-white/[0.04]"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Buka AI Image Studio</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
