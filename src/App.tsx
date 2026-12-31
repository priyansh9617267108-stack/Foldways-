/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';

export default function App() {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const htmlRef = useRef<string | null>(null);
  const rawHtmlRef = useRef<string | null>(null);
  const customCodesRef = useRef<unknown[]>([]);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [customCodeCount, setCustomCodeCount] = useState(0);
  const [exportOpen, setExportOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  const injectCustomCodes = useCallback((html: string, codes: unknown[]) => {
    const start = '/*__FOLDWAYS_EMBEDDED_CODES__*/';
    const end = ';/*__FOLDWAYS_EMBEDDED_CODES_END__*/';
    const sIdx = html.indexOf(start);
    const eIdx = sIdx >= 0 ? html.indexOf(end, sIdx + start.length) : -1;
    if (sIdx < 0 || eIdx < 0) return html;
    const safeJson = JSON.stringify(Array.isArray(codes) ? codes : [])
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    return html.slice(0, sIdx) + start + safeJson + html.slice(eIdx);
  }, []);

  const focusGame = useCallback(() => {
    try {
      frameRef.current?.contentWindow?.focus();
    } catch {
      // Safe no-op if browser restricts iframe focus.
    }
  }, []);

  const ensureHtmlLoaded = useCallback(
    async (codesOverride?: unknown[]) => {
      if (!rawHtmlRef.current) {
        const res = await fetch('/foldways.html', { cache: 'no-store' });
        if (!res.ok) {
          throw new Error('Could not load foldways.html.');
        }
        rawHtmlRef.current = await res.text();
      }
      const codes = Array.isArray(codesOverride)
        ? codesOverride
        : customCodesRef.current;
      const text = injectCustomCodes(rawHtmlRef.current, codes);
      htmlRef.current = text;
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(
        new Blob([text], { type: 'text/html;charset=utf-8' }),
      );
      blobUrlRef.current = nextUrl;
      setBlobUrl(nextUrl);
      setCustomCodeCount(codes.length);
      return { html: text, url: nextUrl };
    },
    [injectCustomCodes],
  );

  useEffect(() => {
    void ensureHtmlLoaded().catch(() => {
      // Loaded lazily when the user opens the download dialog.
    });
    const timer = window.setTimeout(focusGame, 120);
    return () => {
      window.clearTimeout(timer);
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, [ensureHtmlLoaded, focusGame]);

  const openExportDialog = useCallback(
    (incomingCodes?: unknown[]) => {
      const codes = Array.isArray(incomingCodes) ? incomingCodes : [];
      customCodesRef.current = codes;
      setCustomCodeCount(codes.length);
      setCopied(false);
      setDownloaded(false);
      setLoadError(null);
      setExportOpen(true);
      void ensureHtmlLoaded(codes).catch((err) => {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to prepare the file.',
        );
      });
    },
    [ensureHtmlLoaded],
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== frameRef.current?.contentWindow) return;
      if (
        event.data &&
        event.data.type === 'foldways-download' &&
        typeof event.data.code === 'string' &&
        event.data.code.trim().toLowerCase() === 'developer'
      ) {
        try {
          frameRef.current?.contentWindow?.postMessage(
            { type: 'foldways-download-ack' },
            window.location.origin,
          );
        } catch {
          // Ignore postMessage errors.
        }
        const incoming = Array.isArray(event.data.customCodes)
          ? event.data.customCodes
          : [];
        openExportDialog(incoming);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [openExportDialog]);

  const closeExport = useCallback(() => {
    setExportOpen(false);
    window.setTimeout(focusGame, 40);
  }, [focusGame]);

  useEffect(() => {
    if (!exportOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeExport();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exportOpen, closeExport]);

  const handleCopy = async () => {
    try {
      const { html } = await ensureHtmlLoaded();
      let ok = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(html);
          ok = true;
        } catch {
          ok = false;
        }
      }
      if (!ok) {
        const ta = document.createElement('textarea');
        ta.value = html;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      }
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2200);
      } else {
        setLoadError('Clipboard access was blocked by this browser.');
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to copy HTML.',
      );
    }
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#11162b]">
      <iframe
        ref={frameRef}
        src="/foldways.html"
        title="Foldways — 3D Folding Maze Puzzle"
        className="block h-full w-full border-0"
        allow="fullscreen; clipboard-write; autoplay"
        onLoad={focusGame}
      />

      {exportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0f20]/85 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeExport();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-title"
            className="w-full max-w-md rounded-2xl border border-[#d9b45c]/50 bg-[#121830] p-6 text-[#f3e6c4] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="export-title"
                  className="font-serif text-xl font-bold text-[#fff2cf]"
                >
                  Save Standalone HTML
                </h2>
                <p className="mt-1 text-sm text-[#c8bc9d]">
                  Download the updated single-file Foldways game to play offline
                  or share anywhere.
                  {customCodeCount > 0 && (
                    <span className="mt-1 block font-medium text-[#8df097]">
                      Includes {customCodeCount} custom redeem{' '}
                      {customCodeCount === 1 ? 'code' : 'codes'}.
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={closeExport}
                aria-label="Close download dialog"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#d9b45c]/35 bg-[#1c2444] text-[#f3e6c4] transition-colors hover:border-[#ffe7a6] hover:bg-[#2a3562]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loadError && (
              <p className="mt-3 text-sm text-[#ff8b7d]">{loadError}</p>
            )}

            <div className="mt-5 flex flex-wrap gap-2.5">
              {blobUrl ? (
                <a
                  href={blobUrl}
                  download="foldways.html"
                  onClick={() => setDownloaded(true)}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#fff0b8] bg-[#ffc83d] px-4 py-2 text-sm font-semibold text-[#1c1608] transition-colors hover:bg-[#ffd666]"
                >
                  <Download className="h-4 w-4" />
                  <span>{downloaded ? 'Save again' : 'Save foldways.html'}</span>
                </a>
              ) : (
                <a
                  href="/foldways.html"
                  download="foldways.html"
                  onClick={() => setDownloaded(true)}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#fff0b8] bg-[#ffc83d] px-4 py-2 text-sm font-semibold text-[#1c1608] transition-colors hover:bg-[#ffd666]"
                >
                  <Download className="h-4 w-4" />
                  <span>Save foldways.html</span>
                </a>
              )}

              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#d9b45c]/50 bg-[#1c2444] px-4 py-2 text-sm font-semibold text-[#f3e6c4] transition-colors hover:border-[#ffe7a6] hover:bg-[#2a3562]"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[#3ddc74]" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>Copy HTML</span>
                  </>
                )}
              </button>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-[#c8bc9d]">
              {downloaded
                ? 'If your preview window blocked the file save, click Copy HTML and paste it into a file named foldways.html.'
                : 'Tip: If the preview frame blocks direct file downloads, use Copy HTML and save the text as foldways.html.'}
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
