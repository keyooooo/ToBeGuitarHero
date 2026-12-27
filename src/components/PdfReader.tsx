import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  Bot,
  ChevronLeft,
  ChevronRight,
  Crop,
  Eye,
  NotebookPen,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AiAttachment, PdfBookMeta } from '../types';

interface PdfReaderProps {
  book: PdfBookMeta;
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  initialPage: number;
  modalOpen: boolean;
  onPageChange: (page: number) => void;
  onClose: () => void;
  onAskAi: (question: string, attachments: AiAttachment[]) => void;
  onAppendToJournal: (snippet: string) => void;
}

interface CropRect {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export function PdfReader({
  book,
  pdfDoc,
  initialPage,
  modalOpen,
  onPageChange,
  onClose,
  onAskAi,
  onAppendToJournal,
}: PdfReaderProps) {
  const [pageNum, setPageNum] = useState(initialPage);
  const [pageDraft, setPageDraft] = useState(String(initialPage));
  const [scale, setScale] = useState(1.25);
  const [darkPdfFilter, setDarkPdfFilter] = useState(true);
  const [cropMode, setCropMode] = useState(false);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const [pageTextCache, setPageTextCache] = useState('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [savedNoteToast, setSavedNoteToast] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const pageWrapRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const prevRenderDoneRef = useRef<Promise<void>>(Promise.resolve());
  const cropRectRef = useRef<CropRect | null>(null);

  useEffect(() => {
    setPageDraft(String(pageNum));
  }, [pageNum]);

  // Serialized page render (awaits prior cancel completion before drawing to same canvas)
  useEffect(() => {
    if (!canvasRef.current) return;
    let cancelled = false;

    const render = async () => {
      setRenderError(null);
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      await prevRenderDoneRef.current;
      if (cancelled) return;

      try {
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });
        const renderViewport = page.getViewport({ scale: scale * dpr });

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const task = page.render({ canvas, canvasContext: ctx, viewport: renderViewport });
        renderTaskRef.current = task;
        const settled = task.promise.then(
          () => undefined,
          () => undefined,
        );
        prevRenderDoneRef.current = settled;
        try {
          await task.promise;
        } catch (err) {
          const isCancel =
            err instanceof Error && err.name === 'RenderingCancelledException';
          if (isCancel || cancelled) return;
          throw err;
        } finally {
          if (renderTaskRef.current === task) {
            renderTaskRef.current = null;
          }
        }

        if (cancelled) return;

        const textContent = await page.getTextContent();
        if (cancelled) return;

        const fullPageStrings: string[] = [];
        const textLayerDiv = textLayerRef.current;
        if (textLayerDiv) {
          textLayerDiv.innerHTML = '';
          textLayerDiv.style.width = `${Math.floor(viewport.width)}px`;
          textLayerDiv.style.height = `${Math.floor(viewport.height)}px`;

          for (const rawItem of textContent.items) {
            if (!('str' in rawItem) || !rawItem.str) continue;
            fullPageStrings.push(rawItem.str);
            const span = document.createElement('span');
            span.textContent = rawItem.str;
            const tx = pdfjsLib.Util.transform(viewport.transform, rawItem.transform);
            const fontHeight = Math.hypot(tx[2], tx[3]);
            const angle = Math.atan2(tx[1], tx[0]);
            span.style.left = `${tx[4]}px`;
            span.style.top = `${tx[5] - fontHeight}px`;
            span.style.fontSize = `${Math.max(8, fontHeight)}px`;
            span.style.fontFamily = 'sans-serif';
            if (Math.abs(angle) > 0.01) {
              span.style.transform = `rotate(${angle}rad)`;
            }
            textLayerDiv.appendChild(span);
          }
        }
        setPageTextCache(fullPageStrings.join(' ').replace(/\s+/g, ' ').trim());
        onPageChange(pageNum);
      } catch (err) {
        if (!cancelled) {
          setRenderError(`渲染第 ${pageNum} 页失败：${err instanceof Error ? err.message : '未知错误'}`);
        }
      }
    };

    void render();
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, pageNum, scale, onPageChange]);

  // Keyboard page navigation (respects inputs, selects, and open modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'Escape' && cropMode) {
        setCropMode(false);
        setCropRect(null);
        return;
      }
      if (e.key === 'ArrowRight') {
        setPageNum((p) => Math.min(pdfDoc.numPages, p + 1));
      } else if (e.key === 'ArrowLeft') {
        setPageNum((p) => Math.max(1, p - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pdfDoc.numPages, modalOpen, cropMode]);

  // Window-bound crop dragging so releasing outside PDF page never leaves a stuck rectangle
  useEffect(() => {
    if (!cropRect) return;

    const handleMove = (e: MouseEvent) => {
      const wrap = pageWrapRef.current;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      setCropRect((prev) => {
        const next = prev ? { ...prev, endX: x, endY: y } : null;
        cropRectRef.current = next;
        return next;
      });
    };

    const handleUp = () => {
      const finalRect = cropRectRef.current;
      cropRectRef.current = null;
      setCropRect(null);

      if (!finalRect || !canvasRef.current) return;
      const left = Math.min(finalRect.startX, finalRect.endX);
      const top = Math.min(finalRect.startY, finalRect.endY);
      const width = Math.abs(finalRect.endX - finalRect.startX);
      const height = Math.abs(finalRect.endY - finalRect.startY);
      if (width < 24 || height < 24) return;

      const canvas = canvasRef.current;
      const cssWidth = parseFloat(canvas.style.width) || canvas.clientWidth;
      const cssHeight = parseFloat(canvas.style.height) || canvas.clientHeight;
      if (!cssWidth || !cssHeight) return;

      const scaleX = canvas.width / cssWidth;
      const scaleY = canvas.height / cssHeight;
      const offscreen = document.createElement('canvas');
      offscreen.width = Math.max(1, Math.floor(width * scaleX));
      offscreen.height = Math.max(1, Math.floor(height * scaleY));
      const octx = offscreen.getContext('2d');
      if (!octx) return;

      // Paint solid white background first so transparent vector tabs never turn black
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, offscreen.width, offscreen.height);
      octx.drawImage(
        canvas,
        left * scaleX,
        top * scaleY,
        width * scaleX,
        height * scaleY,
        0,
        0,
        offscreen.width,
        offscreen.height,
      );

      const dataUrl = offscreen.toDataURL('image/png');
      setCropMode(false);
      onAskAi('请通俗解读教材中我框选的这一块内容（如果是六线谱或和弦图，请告诉我左手按法和节奏怎么数）：', [
        {
          id: `img-${Date.now()}`,
          type: 'image',
          label: `《${book.title}》第 ${pageNum} 页截图`,
          content: dataUrl,
          source: `第 ${pageNum} 页`,
        },
      ]);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [Boolean(cropRect), book.title, pageNum, onAskAi]);

  const handleCropStart = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cropMode || !pageWrapRef.current) return;
    const rect = pageWrapRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const next = { startX: x, startY: y, endX: x, endY: y };
    cropRectRef.current = next;
    setCropRect(next);
  };

  const commitPageDraft = () => {
    const parsed = Number(pageDraft);
    if (!pageDraft.trim() || !Number.isFinite(parsed)) {
      setPageDraft(String(pageNum));
      return;
    }
    const clamped = Math.max(1, Math.min(pdfDoc.numPages, Math.round(parsed)));
    setPageNum(clamped);
    setPageDraft(String(clamped));
  };

  const handleAskSelectedText = (promptPrefix: string) => {
    if (!selectedText) return;
    onAskAi(promptPrefix, [
      {
        id: `txt-${Date.now()}`,
        type: 'text',
        label: `《${book.title}》第 ${pageNum} 页摘录`,
        content: selectedText,
        source: `第 ${pageNum} 页`,
      },
    ]);
    setSelectedText('');
    window.getSelection()?.removeAllRanges();
  };

  const handleSaveSelectedToJournal = () => {
    if (!selectedText) return;
    onAppendToJournal(`> 摘录自《${book.title}》第 ${pageNum} 页：\n> ${selectedText}`);
    setSelectedText('');
    window.getSelection()?.removeAllRanges();
    setSavedNoteToast(true);
    window.setTimeout(() => setSavedNoteToast(false), 1800);
  };

  const handleAskCurrentPageText = () => {
    if (!pageTextCache) {
      setCropMode(true);
      return;
    }
    onAskAi('请帮我总结这一页的核心知识点，并告诉我应该怎么在电吉他上动手练习：', [
      {
        id: `page-${Date.now()}`,
        type: 'text',
        label: `《${book.title}》第 ${pageNum} 页正文`,
        content: pageTextCache.slice(0, 3500),
        source: `第 ${pageNum} 页`,
      },
    ]);
  };

  const cropBoxStyle = cropRect
    ? {
        left: Math.min(cropRect.startX, cropRect.endX),
        top: Math.min(cropRect.startY, cropRect.endY),
        width: Math.abs(cropRect.endX - cropRect.startX),
        height: Math.abs(cropRect.endY - cropRect.startY),
      }
    : null;

  return (
    <div className="flex h-full flex-col">
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>书架</span>
          </button>
          <span className="max-w-52 truncate text-sm font-medium text-[var(--text-primary)] sm:max-w-xs">
            {book.title}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center rounded-md border"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              disabled={pageNum <= 1}
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              aria-label="上一页"
              className="btn-tactile flex h-7 w-7 items-center justify-center text-[var(--text-secondary)] disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="mono-num flex items-center gap-1 px-1.5 text-xs">
              <input
                type="text"
                inputMode="numeric"
                value={pageDraft}
                onChange={(e) => setPageDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                onBlur={commitPageDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitPageDraft();
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                aria-label="页码"
                className="w-10 bg-transparent text-center font-semibold text-[var(--text-primary)] focus:outline-none"
              />
              <span className="text-[var(--text-muted)]">/ {pdfDoc.numPages}</span>
            </div>
            <button
              type="button"
              disabled={pageNum >= pdfDoc.numPages}
              onClick={() => setPageNum((p) => Math.min(pdfDoc.numPages, p + 1))}
              aria-label="下一页"
              className="btn-tactile flex h-7 w-7 items-center justify-center text-[var(--text-secondary)] disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div
            className="flex items-center rounded-md border"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(0.7, Number((s - 0.15).toFixed(2))))}
              aria-label="缩小"
              className="btn-tactile flex h-7 w-7 items-center justify-center text-[var(--text-secondary)] cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="mono-num px-1.5 text-xs text-[var(--text-secondary)]">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(2.4, Number((s + 0.15).toFixed(2))))}
              aria-label="放大"
              className="btn-tactile flex h-7 w-7 items-center justify-center text-[var(--text-secondary)] cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDarkPdfFilter((v) => !v)}
            title="切换 PDF 暗色护眼滤镜"
            className="btn-tactile flex h-7 items-center gap-1 rounded-md border px-2 text-xs cursor-pointer"
            style={{
              backgroundColor: darkPdfFilter ? 'var(--bg-elevated)' : 'var(--bg-inset)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{darkPdfFilter ? '护眼暗色' : '原色纸张'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCropMode((v) => !v);
              setSelectedText('');
            }}
            className="btn-tactile flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: cropMode ? 'var(--accent)' : 'var(--accent-soft)',
              borderColor: cropMode ? 'var(--accent)' : 'var(--accent-border)',
              color: cropMode ? 'var(--accent-ink)' : 'var(--accent)',
            }}
          >
            <Crop className="h-3.5 w-3.5" />
            <span>{cropMode ? '拖动框选谱面中…' : '框选谱面问 AI'}</span>
          </button>

          <button
            type="button"
            onClick={handleAskCurrentPageText}
            className="btn-tactile flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
          >
            <Bot className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>问这一页</span>
          </button>
        </div>
      </div>

      {renderError && (
        <div
          className="border-b px-4 py-2 text-xs"
          style={{
            backgroundColor: 'var(--danger-soft)',
            borderColor: 'var(--danger-border)',
            color: 'var(--danger)',
          }}
        >
          {renderError}
        </div>
      )}

      {(cropMode || selectedText || savedNoteToast) && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs"
          style={{
            backgroundColor: savedNoteToast ? 'var(--ok-soft)' : 'var(--accent-soft)',
            borderColor: savedNoteToast ? 'var(--ok-border)' : 'var(--accent-border)',
          }}
        >
          {savedNoteToast ? (
            <span className="font-medium text-[var(--ok)]">已摘录到今天的练琴日报。</span>
          ) : cropMode ? (
            <span className="text-[var(--text-primary)]">
              在下方页面按住鼠标左键拖选六线谱、和弦图或扫描段落，松手即截图发送给 AI 私教。
            </span>
          ) : (
            <>
              <span className="max-w-md truncate text-[var(--text-primary)]">
                已选中：「{selectedText}」
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAskSelectedText('这段吉他教材在说什么？请用大白话给我讲明白：')}
                  className="btn-tactile flex items-center gap-1 rounded px-2.5 py-1 font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                >
                  <Bot className="h-3.5 w-3.5" />
                  <span>让私教解释</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleAskSelectedText('请结合电吉他 6 根弦和品格位置，教我怎么把这段乐理落到指板上练：')
                  }
                  className="btn-tactile rounded border px-2 py-1 font-medium text-[var(--text-primary)] cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                >
                  结合指板讲
                </button>
                <button
                  type="button"
                  onClick={handleSaveSelectedToJournal}
                  className="btn-tactile flex items-center gap-1 rounded border px-2 py-1 font-medium text-[var(--text-primary)] cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
                >
                  <NotebookPen className="h-3.5 w-3.5" />
                  <span>记入日报</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div
        className="flex-1 overflow-auto p-6"
        style={{ backgroundColor: 'var(--bg-inset)' }}
        onMouseUp={() => {
          if (cropMode) return;
          setSelectedText(window.getSelection()?.toString().trim() ?? '');
        }}
      >
        <div className="mx-auto flex w-fit justify-center">
          <div
            ref={pageWrapRef}
            onMouseDown={handleCropStart}
            className={`relative overflow-hidden rounded-md border shadow-md ${cropMode ? 'cursor-crosshair select-none' : ''}`}
            style={{ borderColor: 'var(--border-strong)' }}
          >
            <canvas ref={canvasRef} className={darkPdfFilter ? 'pdf-canvas-dark block' : 'block'} />
            <div
              ref={textLayerRef}
              className="pdf-text-layer"
              style={{ pointerEvents: cropMode ? 'none' : 'auto' }}
            />
            {cropBoxStyle && (
              <div
                className="pointer-events-none absolute border-2"
                style={{
                  ...cropBoxStyle,
                  borderColor: 'var(--accent)',
                  backgroundColor: 'rgba(229, 138, 46, 0.18)',
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
