// Reads a multipart/form-data upload with Multer.
// The file is kept in memory and never written to disk, so there are no temporary
// files to clean up and the uploaded filename is never used as a path.

import multer from 'multer';
import { getMaxUploadMb } from '../config/documents.js';
import { AppError } from './error.middleware.js';

export function uploadSingleFile(req, res, next) {
  if (!req.is('multipart/form-data')) {
    return next(new AppError(400, 'Send the file as multipart/form-data in a field named "file"'));
  }

  const maxMb = getMaxUploadMb();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1, fields: 1, parts: 2, fieldSize: 1000 },
    defParamCharset: 'utf8', // so non-English filenames are read correctly
  }).single('file');

  upload(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError(413, `File is too large (maximum ${maxMb} MB)`));
    }
    // Multer's own limit errors, and broken multipart data.
    next(new AppError(400, 'Invalid upload. Send one "file" field and an optional "category" field'));
  });
}
