import * as mammoth from 'mammoth';

export const MAX_BLOG_DOCUMENT_SIZE = 20 * 1024 * 1024;

const allowedImageTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

export const getBlogDocumentType = (file: File): 'docx' | 'pdf' => {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension !== 'docx' && extension !== 'pdf') throw new Error('Choose a DOCX or PDF file.');
  if (file.size > MAX_BLOG_DOCUMENT_SIZE) throw new Error('The selected file is larger than 20 MB.');
  return extension;
};

export const readBlogPdf = async (file: File): Promise<{ filename: string; base64: string }> => {
  if (getBlogDocumentType(file) !== 'pdf') throw new Error('Choose a PDF file.');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string'
      ? resolve(reader.result)
      : reject(new Error('The PDF could not be read.'));
    reader.onerror = () => reject(new Error('The PDF could not be read.'));
    reader.readAsDataURL(file);
  });
  return { filename: file.name, base64: dataUrl.slice(dataUrl.indexOf(',') + 1) };
};

export const extractBlogDocumentContent = async (file: File): Promise<string> => {
  if (getBlogDocumentType(file) !== 'docx') throw new Error('Choose a DOCX file to import editable text.');
  const result = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    {
      convertImage: mammoth.images.imgElement(async (image) => {
        if (!allowedImageTypes.has(image.contentType)) {
          throw new Error('The DOCX contains an unsupported image format (' + image.contentType + '). Use PNG, JPEG, GIF, or WebP images.');
        }
        const base64 = await image.read('base64');
        return { src: 'data:' + image.contentType + ';base64,' + base64 };
      }),
    },
  );
  return result.value.trim();
};
