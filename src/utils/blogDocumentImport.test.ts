import { expect, it } from 'vitest';
import { extractBlogDocumentContent, getBlogDocumentType, readBlogPdf } from './blogDocumentImport';

it('reads the exact original PDF bytes instead of importing page images', async () => {
  const bytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55, 10, 0, 128, 255]);
  const file = new File([bytes], 'Article attachment.pdf', { type: 'application/pdf' });

  const attachment = await readBlogPdf(file);
  expect(attachment.filename).toBe(file.name);
  expect([...atob(attachment.base64)].map((character) => character.charCodeAt(0))).toEqual([...bytes]);
  await expect(extractBlogDocumentContent(file)).rejects.toThrow('Choose a DOCX file');
});

it('rejects file types other than DOCX and PDF', () => {
  const file = new File(['not a blog document'], 'article.txt', { type: 'text/plain' });
  expect(() => getBlogDocumentType(file)).toThrow('Choose a DOCX or PDF file.');
});
