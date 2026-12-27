import { useRef, useState } from 'react';
import { BookOpen, FileText, Trash2, Upload } from 'lucide-react';
import type { PdfBookMeta } from '../types';

interface PdfBookshelfProps {
  books: PdfBookMeta[];
  loading: boolean;
  uploading: boolean;
  errorMsg: string | null;
  onImportFiles: (files: FileList | null) => void;
  onOpenBook: (book: PdfBookMeta) => void;
  onDeleteBook: (id: string) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PdfBookshelf({
  books,
  loading,
  uploading,
  errorMsg,
  onImportFiles,
  onOpenBook,
  onDeleteBook,
}: PdfBookshelfProps) {
  const [dragOver, setDragOver] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-5 md:p-6">
      <div
        className="flex flex-wrap items-end justify-between gap-4 border-b pb-4"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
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
            onImportFiles(e.target.files);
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

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          onImportFiles(e.dataTransfer.files);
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

      {loading ? (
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
          {books.map((book) => {
            const confirming = confirmDeleteId === book.id;
            return (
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
                    onClick={() => onOpenBook(book)}
                    className="btn-tactile rounded-md border px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    继续阅读
                  </button>

                  {confirming ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteBook(book.id);
                        }}
                        className="btn-tactile rounded-md border px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                        style={{
                          backgroundColor: 'var(--danger-soft)',
                          borderColor: 'var(--danger-border)',
                          color: 'var(--danger)',
                        }}
                      >
                        确认移除
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="btn-tactile rounded-md px-2 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(book.id)}
                      title="从本地书架移除"
                      aria-label={`移除 ${book.title}`}
                      className="btn-tactile rounded-md p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
