import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  ChevronLeft,
  ChevronRight,
  Crop,
  Eye,
  FileText,
  NotebookPen,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  deletePdfBook,
  getPdfBookBuffer,
  listPdfBooks,
  savePdfBook,
  updatePdfLastPage,
} from '../lib/pdfDb';
import type { AiAttachment, PdfBookMeta } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfLibraryViewProps {
  onAskAi: (question: string, attachments: AiAttachment[]) => void;
  onAppendToJournal: (snippet: string) => void;
}

interface CropRect {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PdfLibraryView({ onAskAi, onAppendToJournal }: PdfLibraryViewProps) {
  const [books, setBooks] = useState<PdfBookMeta[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active reader state
  const [activeBook, setActiveBook] = useState<PdfBookMeta | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [scale, setScale] = useState(1.25);
  const [darkPdfFilter, setDarkPdfFilter] = useState(true);
  const [cropMode, setCropMode] = useState(false);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const [pageTextCache, setPageTextCache] = useState('');
  const [savedNoteToast, setSavedNoteToast] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const pageWrapRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  useEffect(() => {
    void listPdfBooks()
      .then((list) => setBooks(list))
      .catch(() => setErrorMsg('读取本地书架失败，请检查浏览器是否启用了 IndexedDB。'))
      .finally(() => setLoadingList(false));
  }, []);

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const added: PdfBookMeta[] = [];
      for (const file of Array.from(files)) {
        if (!file.name.toLowerCase().endsWith('.pdf')) continue;
        const buf = await file.arrayBuffer();
        const task = pdfjsLib.getDocument({ data: buf.slice(0) });
        const doc = await task.promise;
        const meta = await savePdfBook(file, doc.numPages);
        await doc.destroy();
        added.push(meta);
      }
      if (added.length === 0) {
        setErrorMsg('请选择有效的 .pdf 文件。');
      } else {
        setBooks((prev) => [...added, ...prev]);
      }
    } catch (err) {
      setErrorMsg(`导入 PDF 失败：${err instanceof Error ? err.message : '无法解析文件'}`);
    } finally {
      setUploading(false);
    }
  };

  const handleOpenBook = async (book: PdfBookMeta) => {
    setErrorMsg(null);
    try {
      const buffer = await getPdfBookBuffer(book.id);
      if (!buffer) {
        setErrorMsg('找不到该电子书的本地缓存，请重新导入。');
        return;
      }
      if (pdfDoc) {
        await pdfDoc.destroy();
      }
      const loadingTask = pdfjsLib.getDocument({ data: buffer.slice(0) });
      const doc = await loadingTask.promise;
      setPdfDoc(doc);
      setActiveBook(book);
      setPageNum(Math.min(Math.max(1, book.lastPage || 1), doc.numPages));
      setSelectedText('');
      setCropMode(false);
    } catch (err) {
      setErrorMsg(`打开电子书失败：${err instanceof Error ? err.message : '解析错误'}`);
    }
  };

  const handleCloseBook = () => {
    if (pdfDoc) {
      void pdfDoc.destroy();
      setPdfDoc(null);
    }
    setActiveBook(null);
    setSelectedText('');
    setCropMode(false);
    setCropRect(null);
  };

  const handleDeleteBook = async (id: string) => {
    await deletePdfBook(id);
    setBooks((prev) => prev.filter((b) => b.id !== id));
  };

  // Render active page + text layer
  useEffect(() => {
    if (!pdfDoc || !activeBook || !canvasRef.current) return;
    let cancelled = false;

    const render = async () => {
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }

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
      try {
        await task.promise;
      } catch {
        return;
      }

      if (cancelled) return;

      // Render selectable text layer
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
          span.style.left = `${tx[4]}px`;
          span.style.top = `${tx[5] - fontHeight}px`;
          span.style.fontSize = `${Math.max(8, fontHeight)}px`;
          span.style.fontFamily = 'sans-serif';
          textLayerDiv.appendChild(span);
        }
      }
      setPageTextCache(fullPageStrings.join(' ').replace(/\s+/g, ' ').trim());

      // Save progress
      void updatePdfLastPage(activeBook.id, pageNum);
      setBooks((prev) => prev.map((b) => (b.id === activeBook.id ? { ...b, lastPage: pageNum } : b)));
    };

    void render();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, activeBook, pageNum, scale]);

  // Keyboard page navigation inside reader
  useEffect(() => {
    if (!pdfDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') {
        setPageNum((p) => Math.min(pdfDoc.numPages, p + 1));
      } else if (e.key === 'ArrowLeft') {
        setPageNum((p) => Math.max(1, p - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pdfDoc]);

  // Track text selection inside PDF page
  const handleMouseUpText = () => {
    if (cropMode) return;
    const sel = window.getSelection()?.toString().trim() ?? '';
    setSelectedText(sel);
  };

  // Crop region handlers
  const handleCropStart = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cropMode || !pageWrapRef.current) return;
    const rect = pageWrapRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setCropRect({ startX: x, startY: y, endX: x, endY: y });
  };

  const handleCropMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cropMode || !cropRect || !pageWrapRef.current) return;
    const rect = pageWrapRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    setCropRect((prev) => (prev ? { ...prev, endX: x, endY: y } : null));
  };

  const handleCropEnd = () => {
    if (!cropMode || !cropRect || !canvasRef.current || !pageWrapRef.current || !activeBook) {
      setCropRect(null);
      return;
    }

    const left = Math.min(cropRect.startX, cropRect.endX);
    const top = Math.min(cropRect.startY, cropRect.endY);
    const width = Math.abs(cropRect.endX - cropRect.startX);
    const height = Math.abs(cropRect.endY - cropRect.startY);
    setCropRect(null);

    if (width < 24 || height < 24) return;

    const canvas = canvasRef.current;
    const cssWidth = parseFloat(canvas.style.width) || canvas.clientWidth;
    const cssHeight = parseFloat(canvas.style.height) || canvas.clientHeight;
    const scaleX = canvas.width / cssWidth;
    const scaleY = canvas.height / cssHeight;

    const offscreen = document.createElement('canvas');
    offscreen.width = Math.max(1, Math.floor(width * scaleX));
    offscreen.height = Math.max(1, Math.floor(height * scaleY));
    const octx = offscreen.getContext('2d');
    if (!octx) return;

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
        label: `《${activeBook.title}》第 ${pageNum} 页截图`,
        content: dataUrl,
        source: `第 ${pageNum} 页`,
      },
    ]);
  };

  const handleAskSelectedText = (promptPrefix: string) => {
    if (!activeBook || !selectedText) return;
    onAskAi(promptPrefix, [
      {
        id: `txt-${Date.now()}`,
        type: 'text',
        label: `《${activeBook.title}》第 ${pageNum} 页摘录`,
        content: selectedText,
        source: `第 ${pageNum} 页`,
      },
    ]);
    setSelectedText('');
    window.getSelection()?.removeAllRanges();
  };

  const handleSaveSelectedToJournal = () => {
    if (!activeBook || !selectedText) return;
    onAppendToJournal(`> 摘录自《${activeBook.title}》第 ${pageNum} 页：\n> ${selectedText}`);
    setSelectedText('');
    window.getSelection()?.removeAllRanges();
    setSavedNoteToast(true);
    window.setTimeout(() => setSavedNoteToast(false), 1800);
  };

  const handleAskCurrentPageText = () => {
    if (!activeBook) return;
    if (!pageTextCache) {
      setCropMode(true);
      return;
    }
    onAskAi('请帮我总结这一页的核心知识点，并告诉我应该怎么在电吉他上动手练习：', [
      {
        id: `page-${Date.now()}`,
        type: 'text',
        label: `《${activeBook.title}》第 ${pageNum} 页正文`,
        content: pageTextCache.slice(0, 3500),
        source: `第 ${pageNum} 页`,
      },
    ]);
  };

  // --- VIEW A: Bookshelf ---
  if (!activeBook || !pdfDoc) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-5 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">教材书架（本地 PDF）</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              拖入你收藏的电吉他教学 PDF。所有电子书仅存在本机浏览器 IndexedDB，绝不上传或写入 Git 仓库。
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="btn-tactile flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
          >
            <Upload className="h-4 w-4" />
            <span>{uploading ? '正在导入...' : '导入本地 PDF'}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleImportFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {errorMsg && (
          <div
            className="rounded-lg border px-3.5 py-2.5 text-xs"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger-border)',
              color: 'var(--danger)',
            }}
          >
            {errorMsg}
          </div>
        )}

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void handleImportFiles(e.dataTransfer.files);
          }}
          className="flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-9 text-center"
          style={{
            backgroundColor: dragOver ? 'var(--accent-soft)' : 'var(--bg-panel)',
            borderColor: dragOver ? 'var(--accent)' : 'var(--border-strong)',
          }}
        >
          <BookOpen className="mb-2.5 h-7 w-7 text-[var(--accent)]" strokeWidth={1.75} />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            把吉他教材 PDF 拖到这里，或点击右上角按钮导入
          </p>
          <p className="mt-1 max-w-lg text-xs text-[var(--text-muted)]">
            打开后支持直接划词问 Kimi 私教；如果是扫描版或包含六线谱/和弦图，可直接用「框选谱面问 AI」截图发给多模态模型。
          </p>
        </div>

        {/* Book list */}
        {loadingList ? (
          <div className="space-y-2">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-16 animate-pulse rounded-lg border"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
              />
            ))}
          </div>
        ) : books.length === 0 ? (
          <div
            className="rounded-xl border p-6 text-center text-sm text-[var(--text-muted)]"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
          >
            书架还是空的。拖入一本你正在看的电吉他教材（如乐理书、爬格子教材或曲谱集）即可开始边看边问 AI。
          </div>
        ) : (
          <div
            className="divide-y rounded-xl border"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
          >
            {books.map((book) => (
              <div
                key={book.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--accent)',
                    }}
                  >
                    <FileText className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[var(--text-primary)]">{book.title}</div>
                    <div className="mono-num mt-0.5 text-xs text-[var(--text-muted)]">
                      上次读到第 {book.lastPage} / {book.pageCount} 页 · {formatFileSize(book.fileSize)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleOpenBook(book)}
                    className="btn-tactile rounded-md border px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    继续阅读
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteBook(book.id)}
                    title="从本地书架移除"
                    aria-label={`移除 ${book.title}`}
                    className="btn-tactile rounded-md p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- VIEW B: Embedded PDF Reader ---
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
      {/* Reader Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={handleCloseBook}
            className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>书架</span>
          </button>
          <span className="max-w-52 truncate text-sm font-medium text-[var(--text-primary)] sm:max-w-xs">
            {activeBook.title}
          </span>
        </div>

        {/* Page & Zoom Controls */}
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
                type="number"
                min={1}
                max={pdfDoc.numPages}
                value={pageNum}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v >= 1 && v <= pdfDoc.numPages) setPageNum(v);
                }}
                aria-label="页码"
                className="w-10 bg-transparent text-center font-semibold text-[var(--text-primary)] focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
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

      {/* Helper banner when crop mode or selection is active */}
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

      {/* PDF Canvas Viewport */}
      <div
        className="flex-1 overflow-auto p-6"
        style={{ backgroundColor: 'var(--bg-inset)' }}
        onMouseUp={handleMouseUpText}
      >
        <div className="mx-auto flex w-fit justify-center">
          <div
            ref={pageWrapRef}
            onMouseDown={handleCropStart}
            onMouseMove={handleCropMove}
            onMouseUp={handleCropEnd}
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
