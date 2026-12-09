import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getDocument, GlobalWorkerOptions, TextLayer, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import './blogPdfPages.css';

GlobalWorkerOptions.workerSrc = workerUrl;

function PdfPage({ document, number }: { document: PDFDocumentProxy; number: number }) {
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void document.getPage(number).then((loadedPage) => {
      if (active) setPage(loadedPage);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [document, number]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const intersection = new IntersectionObserver(([entry]) => {
      setNearViewport(entry.isIntersecting);
    }, { rootMargin: '800px 0px' });
    const resize = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    intersection.observe(element);
    resize.observe(element);
    return () => {
      intersection.disconnect();
      resize.disconnect();
    };
  }, []);

  const original = page?.getViewport({ scale: 1 });
  const scale = original && width > 0 ? width / original.width : 1;

  useEffect(() => {
    const target = canvas.current;
    const textContainer = text.current;
    if (!page || !target || !textContainer || width === 0 || !nearViewport) return;
    const viewport = page.getViewport({ scale });
    const pixelRatio = Math.min(
      Math.max(window.devicePixelRatio, 1),
      4096 / Math.max(viewport.width, viewport.height),
      Math.sqrt(6_000_000 / (viewport.width * viewport.height)),
    );
    target.width = Math.max(1, Math.floor(viewport.width * pixelRatio));
    target.height = Math.max(1, Math.floor(viewport.height * pixelRatio));
    const render = page.render({
      canvas: target,
      viewport,
      transform: [target.width / viewport.width, 0, 0, target.height / viewport.height, 0, 0],
    });
    const textLayer = new TextLayer({
      textContentSource: page.streamTextContent(),
      container: textContainer,
      viewport,
    });
    let active = true;
    void render.promise.then(() => {
      if (active) setFailed(false);
    }).catch(() => {
      if (active) setFailed(true);
    });
    void textLayer.render().catch(() => {});
    return () => {
      active = false;
      render.cancel();
      textLayer.cancel();
      textContainer.replaceChildren();
    };
  }, [nearViewport, page, scale, width]);

  return (
    <div
      ref={container}
      role="group"
      aria-label={`Page ${number}`}
      className="relative w-full overflow-hidden bg-white ring-1 ring-gray-200"
      style={{
        aspectRatio: original ? `${original.width} / ${original.height}` : '210 / 297',
        '--total-scale-factor': scale * (page?.userUnit ?? 1),
      } as CSSProperties}
    >
      {nearViewport && page && (
        <>
          <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
          <div ref={text} className="blog-pdf-text" />
        </>
      )}
      {failed && (
        <p role="status" className="absolute inset-x-0 top-0 bg-white p-4 text-sm text-slate-600">
          This page could not be displayed. Download the PDF to read it.
        </p>
      )}
    </div>
  );
}

export default function BlogPdfPages({ file }: { file: Blob }) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let task: ReturnType<typeof getDocument> | undefined;
    void file.arrayBuffer().then((bytes) => {
      if (!active) return;
      task = getDocument({ data: new Uint8Array(bytes) });
      return task.promise.then((loadedDocument) => {
        if (active) setDocument(loadedDocument);
      });
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      void task?.destroy();
    };
  }, [file]);

  if (!document) {
    return (
      <p role="status" className="text-sm text-slate-600">
        {failed ? 'Preview unavailable. You can still download the PDF.' : 'Loading PDF…'}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {Array.from({ length: document.numPages }, (_, index) => (
        <PdfPage key={index + 1} document={document} number={index + 1} />
      ))}
    </div>
  );
}
