import { lazy, Suspense, useEffect, useState } from 'react';
import { blogService, type BlogPost } from '@/services/blog.service';

const BlogPdfPages = lazy(() => import('./BlogPdfPages'));

export default function BlogPdfAttachment({ post, draft }: { post: BlogPost; draft: boolean }) {
  const [attachment, setAttachment] = useState<{ file: Blob; url: string } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setAttachment(null);
    setError(false);

    void blogService.getPdf(post.id, draft, controller.signal).then((pdf) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(pdf);
      setAttachment({ file: pdf, url: objectUrl });
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [post, draft]);

  return (
    <section aria-label="PDF attachment" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="min-w-0 break-words font-semibold text-[#1A202C]">{post.pdfFilename}</h2>
        {attachment && (
          <a href={attachment.url} download={post.pdfFilename} className="font-semibold text-[#8B0000] underline">
            Download PDF
          </a>
        )}
      </div>
      {attachment ? (
        <Suspense fallback={<p role="status" className="text-sm text-slate-600">Loading PDF…</p>}>
          <BlogPdfPages key={attachment.url} file={attachment.file} />
        </Suspense>
      ) : (
        <p role={error ? 'alert' : 'status'} className="text-sm text-slate-600">
          {error ? 'The PDF could not be loaded. Refresh the article to try again.' : 'Loading PDF…'}
        </p>
      )}
    </section>
  );
}
