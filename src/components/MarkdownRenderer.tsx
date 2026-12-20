import { useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Highlight, themes } from 'prism-react-renderer';
import { Check, Copy } from 'lucide-react';
import { isSafeHref } from '../utils/chatHelpers';
import type { ThemeMode } from '../types/vexx';

interface MarkdownRendererProps {
  content: string;
  theme: ThemeMode;
  className?: string;
  streaming?: boolean;
}

function CodeBlock({
  language,
  code,
  theme,
}: {
  language: string;
  code: string;
  theme: ThemeMode;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div
      className={`my-3 overflow-hidden rounded-xl border ${
        theme === 'dark'
          ? 'border-white/10 bg-[#0D0F14]'
          : 'border-black/10 bg-[#F8F9FB]'
      }`}
    >
      <div
        className={`flex items-center justify-between border-b px-3.5 py-2 text-xs ${
          theme === 'dark'
            ? 'border-white/[0.08] bg-white/[0.02] text-[#A0A8B6]'
            : 'border-black/[0.07] bg-black/[0.02] text-[#4E5563]'
        }`}
      >
        <span className="font-mono">{language || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Salin kode ${language || 'text'}`}
          className="flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 py-1 transition-colors hover:bg-white/10 sm:min-h-[28px] sm:px-2"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5" />
              <span>Disalin</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Salin</span>
            </>
          )}
        </button>
      </div>

      <div className="overflow-x-auto px-4 py-3.5">
        <Highlight
          theme={theme === 'dark' ? themes.vsDark : themes.github}
          code={code.replace(/\n$/, '')}
          language={language || 'tsx'}
        >
          {({ tokens, getLineProps, getTokenProps }) => (
            <pre
              className="font-mono text-[12.5px] leading-[1.65] sm:text-[13px]"
              style={{ background: 'transparent', margin: 0 }}
            >
              {tokens.map((line, i) => (
                <div key={i} {...getLineProps({ line })}>
                  {line.map((token, key) => (
                    <span key={key} {...getTokenProps({ token })} />
                  ))}
                </div>
              ))}
            </pre>
          )}
        </Highlight>
      </div>
    </div>
  );
}

export function MarkdownRenderer({
  content,
  theme,
  className = '',
  streaming = false,
}: MarkdownRendererProps) {
  return (
    <div className={`min-w-0 break-words space-y-2.5 ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="font-display vx-text mt-3.5 mb-1.5 text-xl font-semibold tracking-tight sm:text-2xl">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-display vx-text mt-3 mb-1.5 text-lg font-semibold tracking-tight sm:text-xl">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="font-display vx-text mt-2.5 mb-1 text-base font-semibold sm:text-lg">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="vx-text leading-[1.65]">{children}</p>,
          ul: ({ children }) => (
            <ul className="vx-text list-disc space-y-1 pl-5 marker:text-silver">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="vx-text list-decimal space-y-1 pl-5 marker:text-silver">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-[1.6]">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="vx-border vx-text-muted my-2.5 rounded-xl border-l-2 bg-black/[0.03] px-4 py-2 dark:bg-white/[0.03]">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="vx-border my-3.5 border-t" />,
          a: ({ href, children }: { href?: string; children?: ReactNode }) => {
            if (!isSafeHref(href)) {
              return <span>{children}</span>;
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-silver/60 underline-offset-4 transition-colors hover:decoration-white"
              >
                {children}
              </a>
            );
          },
          table: ({ children }) => (
            <div className="vx-border my-3 overflow-x-auto rounded-xl border">
              <table className="w-full border-collapse text-left text-sm">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-black/[0.04] dark:bg-white/[0.04]">{children}</thead>
          ),
          th: ({ children }) => (
            <th className="vx-border vx-text border-b px-3 py-2 font-semibold">{children}</th>
          ),
          td: ({ children }) => (
            <td className="vx-border vx-text-muted border-b px-3 py-2 align-top">{children}</td>
          ),
          code: ({ className: codeClassName, children }) => {
            const match = /language-([\w-]+)/.exec(codeClassName || '');
            const raw = String(children ?? '');
            const isMultiline = Boolean(match) || raw.includes('\n');
            if (isMultiline) {
              return (
                <CodeBlock
                  language={match ? match[1] : 'text'}
                  code={raw}
                  theme={theme}
                />
              );
            }
            return (
              <code className="vx-border rounded-md border bg-black/[0.05] px-1.5 py-0.5 font-mono text-[0.9em] dark:bg-white/[0.08]">
                {children}
              </code>
            );
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {content}
      </ReactMarkdown>
      {streaming && (
        <span aria-hidden="true" className="vx-stream-caret" />
      )}
    </div>
  );
}
