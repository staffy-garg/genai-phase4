// Gets plain text out of PDF, DOCX and TXT files held in memory.
// Every extractor returns: { pageCount, pages: [{ pageNumber, text }] }
// pageNumber and pageCount are null for formats that have no fixed pages.

import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { MAX_DOCX_UNPACKED_BYTES, MAX_PDF_PAGES } from '../config/documents.js';
import { AppError } from '../middleware/error.middleware.js';

const SUPPORTED = 'Supported types are PDF, DOCX and TXT';
const MIN_LETTERS = 20; // fewer letters and digits than this is not meaningful text

const unreadable = (message) => new AppError(422, message);

// Tidies spacing while keeping every word and the paragraph breaks.
export function cleanText(text) {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F\u00AD\uFEFF]/g, '') // control characters
    .replace(/[^\S\n]+/g, ' ') // runs of spaces and tabs
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractPdf(buffer) {
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer), { verbosity: 0 });
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw unreadable(`PDF has too many pages (maximum ${MAX_PDF_PAGES})`);
    }

    const { totalPages, text } = await extractText(pdf, { mergePages: false });

    return {
      pageCount: totalPages,
      pages: text.map((pageText, index) => ({ pageNumber: index + 1, text: pageText })),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error.name === 'PasswordException') {
      throw unreadable('The PDF is password protected. Remove the password and upload it again');
    }
    console.error(`PDF extraction failed: ${error.name}`);
    throw unreadable('Could not read the PDF. The file may be corrupted');
  } finally {
    await pdf?.loadingTask?.destroy();
  }
}

// Adds up the unpacked sizes listed in the zip's table of contents.
function unpackedSize(zip) {
  let total = 0;
  const signature = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
  for (let at = zip.indexOf(signature); at !== -1 && at + 28 <= zip.length; at = zip.indexOf(signature, at + 4)) {
    total += zip.readUInt32LE(at + 24);
  }
  return total;
}

export async function extractDocx(buffer) {
  if (unpackedSize(buffer) > MAX_DOCX_UNPACKED_BYTES) {
    throw unreadable('The DOCX file is too large once unpacked');
  }

  try {
    // extractRawText puts a blank line after every paragraph.
    const { value } = await mammoth.extractRawText({ buffer });
    return { pageCount: null, pages: [{ pageNumber: null, text: value }] };
  } catch (error) {
    console.error(`DOCX extraction failed: ${error.name}`);
    throw unreadable('Could not read the DOCX file. It may be corrupted');
  }
}

export async function extractTxt(buffer) {
  // UTF-16 files start with a byte order mark; everything else must be UTF-8.
  let encoding = 'utf-8';
  if (buffer[0] === 0xff && buffer[1] === 0xfe) encoding = 'utf-16le';
  if (buffer[0] === 0xfe && buffer[1] === 0xff) encoding = 'utf-16be';

  let text;
  try {
    // fatal: true throws on invalid bytes instead of inserting "�".
    text = new TextDecoder(encoding, { fatal: true }).decode(buffer);
  } catch {
    throw unreadable('The text file is not valid UTF-8 or UTF-16');
  }

  if (text.includes('\u0000')) throw unreadable('The file does not look like a text file');

  return { pageCount: null, pages: [{ pageNumber: null, text }] };
}

const EXTRACTORS = { '.pdf': extractPdf, '.docx': extractDocx, '.txt': extractTxt };

// Checks that the extension is allowed AND that the bytes match it.
export async function detectType(buffer, filename) {
  const extension = path.extname(filename).toLowerCase();
  if (!Object.hasOwn(EXTRACTORS, extension)) throw new AppError(415, SUPPORTED);

  // Looks at the file's first bytes. Plain text has no signature (undefined).
  let detected;
  try {
    detected = await fileTypeFromBuffer(buffer);
  } catch {
    throw unreadable('The file is damaged and its type could not be read');
  }

  const matches = extension === '.txt' ? !detected : detected?.ext === extension.slice(1);
  if (!matches) {
    throw new AppError(415, `The file content does not match the ${extension} extension. ${SUPPORTED}`);
  }

  return extension;
}

export async function extractDocument(buffer, filename) {
  const extension = await detectType(buffer, filename);
  const { pageCount, pages } = await EXTRACTORS[extension](buffer);

  const cleaned = pages
    .map((page) => ({ ...page, text: cleanText(page.text) }))
    .filter((page) => page.text !== '');

  const letters = cleaned.reduce((n, page) => n + (page.text.match(/[\p{L}\p{N}]/gu)?.length ?? 0), 0);
  if (letters < MIN_LETTERS) {
    throw unreadable(
      extension === '.pdf'
        ? 'No meaningful text found. The PDF may be scanned images, and OCR is not supported'
        : 'No meaningful text found in the file'
    );
  }

  return { fileType: extension.slice(1), pageCount, pages: cleaned };
}
