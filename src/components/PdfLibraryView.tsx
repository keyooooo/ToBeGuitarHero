import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  deletePdfBook,
  getPdfBookBuffer,
  listPdfBooks,
  savePdfBook,
  updatePdfLastPage,
} from '../lib/pdfDb';
import type { AiAttachment, PdfBookMeta } from '../types';
import { PdfBookshelf } from './PdfBookshelf';
import { PdfReader } from './PdfReader';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfLibraryViewProps {
  modalOpen: boolean;
  onAskAi: (question: string, attachments: AiAttachment[]) => void;
  onAppendToJournal: (snippet: string) => void;
}

export function PdfLibraryView({ modalOpen, onAskAi, onAppendToJournal }: PdfLibraryViewProps) {
  const [books, setBooks] = useState<PdfBookMeta[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeBook, setActiveBook] = useState<PdfBookMeta | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);

  const openRequestIdRef = useRef(0);
  const activeDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  useEffect(() => {
    void listPdfBooks()
      .then((list) => setBooks(list))
      .catch(() => setErrorMsg('读取本地书架失败，请检查浏览器是否启用了 IndexedDB。'))
      .finally(() => setLoadingList(false));
  }, []);

  // Ensure PDF.js worker/document resources are always destroyed when leaving this view
  useEffect(() => {
    return () => {
      openRequestIdRef.current += 1;
      if (activeDocRef.current) {
        void activeDocRef.current.destroy();
        activeDocRef.current = null;
      }
    };
  }, []);

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const added: PdfBookMeta[] = [];
      for (const file of Array.from(files)) {
        if (!file.name.toLowerCase().endsWith('.pdf')) continue;
        // Read binary once and reuse for storage (slice only for pdf.js transfer)
        const buf = await file.arrayBuffer();
        const task = pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) });
        const doc = await task.promise;
        const pageCount = doc.numPages;
        await doc.destroy();
        const meta = await savePdfBook(file, pageCount, buf);
        added.push(meta);
      }
      if (added.length === 0) {
        setErrorMsg('请选择有效的 .pdf 文件。');
      } else {
        setBooks((prev) => [...added, ...prev]);
      }
    } catch (err) {
      setErrorMsg(`导入 PDF 失败：${err instanceof Error ? err.message : '无法解析文件或存储空间不足'}`);
    } finally {
      setUploading(false);
    }
  };

  const handleOpenBook = async (book: PdfBookMeta) => {
    const reqId = ++openRequestIdRef.current;
    setErrorMsg(null);
    try {
      const buffer = await getPdfBookBuffer(book.id);
      if (reqId !== openRequestIdRef.current) return;
      if (!buffer) {
        setErrorMsg('找不到该电子书的本地缓存，请重新导入。');
        return;
      }

      const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)) });
      const doc = await loadingTask.promise;
      if (reqId !== openRequestIdRef.current) {
        await doc.destroy();
        return;
      }

      if (activeDocRef.current) {
        void activeDocRef.current.destroy();
      }
      activeDocRef.current = doc;
      setPdfDoc(doc);
      setActiveBook(book);
    } catch (err) {
      if (reqId === openRequestIdRef.current) {
        setErrorMsg(`打开电子书失败：${err instanceof Error ? err.message : '解析错误'}`);
      }
    }
  };

  const handleCloseBook = () => {
    openRequestIdRef.current += 1;
    if (activeDocRef.current) {
      void activeDocRef.current.destroy();
      activeDocRef.current = null;
    }
    setPdfDoc(null);
    setActiveBook(null);
  };

  const handleDeleteBook = async (id: string) => {
    setErrorMsg(null);
    try {
      await deletePdfBook(id);
      setBooks((prev) => prev.filter((b) => b.id !== id));
    } catch (err) {
      setErrorMsg(`移除电子书失败：${err instanceof Error ? err.message : '数据库异常'}`);
    }
  };

  const handlePageChange = useCallback(
    (page: number) => {
      if (!activeBook) return;
      const bookId = activeBook.id;
      void updatePdfLastPage(bookId, page).catch(() => {});
      setBooks((prev) => prev.map((b) => (b.id === bookId ? { ...b, lastPage: page } : b)));
    },
    [activeBook],
  );

  if (activeBook && pdfDoc) {
    return (
      <PdfReader
        book={activeBook}
        pdfDoc={pdfDoc}
        initialPage={Math.min(Math.max(1, activeBook.lastPage || 1), pdfDoc.numPages)}
        modalOpen={modalOpen}
        onPageChange={handlePageChange}
        onClose={handleCloseBook}
        onAskAi={onAskAi}
        onAppendToJournal={onAppendToJournal}
      />
    );
  }

  return (
    <PdfBookshelf
      books={books}
      loading={loadingList}
      uploading={uploading}
      errorMsg={errorMsg}
      onImportFiles={(files) => void handleImportFiles(files)}
      onOpenBook={(book) => void handleOpenBook(book)}
      onDeleteBook={(id) => void handleDeleteBook(id)}
    />
  );
}
