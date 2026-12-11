/**
 * PDF API Routes
 */

const express = require('express');
const multer = require('multer');
const path = require('path');
const fsSync = require('fs');
const fs = fsSync.promises;
const PDFProcessor = require('../pdfProcessor');
const { createZipBuffer } = require('../utils/zipBuilder');

const router = express.Router();
const UPLOADS_DIR = path.join(__dirname, '../uploads');
const SPLIT_DIR_TTL_MS = 60 * 60 * 1000; // 1 hour

// Periodically clean up old split-* directories so disk usage stays bounded
const cleanupOldSplitDirs = async () => {
  try {
    if (!fsSync.existsSync(UPLOADS_DIR)) return;
    const entries = await fs.readdir(UPLOADS_DIR, { withFileTypes: true });
    const now = Date.now();
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name.startsWith('split-')) {
        const dirPath = path.join(UPLOADS_DIR, entry.name);
        const stat = await fs.stat(dirPath).catch(() => null);
        if (stat && now - stat.mtimeMs > SPLIT_DIR_TTL_MS) {
          await fs.rm(dirPath, { recursive: true, force: true }).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.error('[Cleanup] Failed cleaning split directories:', err.message);
  }
};

const cleanupInterval = setInterval(cleanupOldSplitDirs, 15 * 60 * 1000);
if (cleanupInterval.unref) cleanupInterval.unref();

// Helper function to produce a safe Content-Disposition output filename
function getOutputFilename(originalFilename, operation) {
  if (!originalFilename) return `${operation}.pdf`;
  const safeBase = path
    .basename(String(originalFilename))
    .replace(/\.pdf$/i, '')
    .replace(/["\r\n\\/:*?<>|]/g, '_')
    .trim();
  return `${safeBase || 'document'}-${operation}.pdf`;
}

// Use memory storage to avoid disk I/O and prevent orphaned upload leaks
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB per file
    files: 50 // Maximum 50 files
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'), false);
    }
  }
});

// Error handler for multer errors
const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'File too large. Maximum file size is 50MB per file.'
      });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({
        error: 'Too many files. Maximum is 50 files at once.'
      });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        error: 'Unexpected file field.'
      });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message });
  }
  next();
};

/**
 * POST /api/pdf/combine
 * Combine multiple PDFs (supports batch and selective modes)
 */
router.post('/combine', upload.array('files', 50), handleMulterError, async (req, res) => {
  try {
    if (!req.files || req.files.length < 2) {
      return res.status(400).json({ error: 'Please upload at least 2 PDF files (maximum 50 files per request)' });
    }

    const mode = req.body.mode || 'batch';
    const inputBuffers = req.files.map(f => f.buffer);
    let pdfBytes;

    if (mode === 'selective' && req.files.length === 2) {
      const pages1 = JSON.parse(req.body.pages1 || '[]');
      const pages2 = JSON.parse(req.body.pages2 || '[]');
      pdfBytes = await PDFProcessor.selectiveCombinePDFs(inputBuffers[0], inputBuffers[1], pages1, pages2);
    } else {
      pdfBytes = await PDFProcessor.combinePDFsToBytes(inputBuffers);
    }

    const outputFilename = getOutputFilename(req.body.originalFilename, mode === 'selective' ? 'merged' : 'combined');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/pdf/extract
 * Extract specific pages from a PDF
 */
router.post('/extract', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const pageIndices = JSON.parse(req.body.pageIndices || '[]');
    if (!Array.isArray(pageIndices) || pageIndices.length === 0) {
      return res.status(400).json({ error: 'Invalid page indices' });
    }

    const pdfBytes = await PDFProcessor.extractPagesToBytes(req.file.buffer, pageIndices);

    const outputFilename = getOutputFilename(req.body.originalFilename, 'extracted');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/pdf/reorder
 * Reorder pages in a PDF
 */
router.post('/reorder', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const newOrder = JSON.parse(req.body.newOrder || '[]');
    if (!Array.isArray(newOrder) || newOrder.length === 0) {
      return res.status(400).json({ error: 'Invalid page order' });
    }

    const pdfBytes = await PDFProcessor.reorderPagesToBytes(req.file.buffer, newOrder);

    const outputFilename = getOutputFilename(req.body.originalFilename, 'reordered');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/pdf/rotate
 * Rotate pages in a PDF
 */
router.post('/rotate', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const pageIndices = JSON.parse(req.body.pageIndices || '[]');
    const parsedAngle = parseInt(req.body.angle, 10);
    const angle = Number.isNaN(parsedAngle) ? 90 : parsedAngle;

    if (!Array.isArray(pageIndices) || pageIndices.length === 0) {
      return res.status(400).json({ error: 'No page indices specified' });
    }

    const pdfBytes = await PDFProcessor.rotatePagesTobytes(req.file.buffer, pageIndices, angle);

    const outputFilename = getOutputFilename(req.body.originalFilename, 'rotated');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    console.error('[rotate] Error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/pdf/watermark
 * Add watermark to PDF
 */
router.post('/watermark', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const watermarkText = req.body.text || 'WATERMARK';
    const parsedFontSize = parseInt(req.body.fontSize, 10);
    const parsedOpacity = parseFloat(req.body.opacity);
    const parsedAngle = parseInt(req.body.angle, 10);

    const options = {
      fontSize: Number.isNaN(parsedFontSize) ? 60 : parsedFontSize,
      opacity: Number.isNaN(parsedOpacity) ? 0.3 : parsedOpacity,
      angle: Number.isNaN(parsedAngle) ? -45 : parsedAngle
    };

    const pdfBytes = await PDFProcessor.addWatermarkToBytes(req.file.buffer, watermarkText, options);

    const outputFilename = getOutputFilename(req.body.originalFilename, 'watermarked');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/pdf/compress
 * Compress a PDF
 */
router.post('/compress', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const options = {
      quality: req.body.quality || 'medium',
      stripMetadata: req.body.stripMetadata === 'true'
    };

    const pdfBytes = await PDFProcessor.compressPDFToBytes(req.file.buffer, options);

    const outputFilename = getOutputFilename(req.body.originalFilename, 'compressed');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/pdf/metadata
 * Get PDF metadata
 */
router.post('/metadata', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const metadata = await PDFProcessor.getMetadata(req.file.buffer);
    res.json({ success: true, metadata });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/pdf/update-metadata
 * Update PDF metadata and return modified PDF
 */
router.post('/update-metadata', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const metadata = {
      title: req.body.title,
      author: req.body.author,
      subject: req.body.subject,
      creator: req.body.creator,
      producer: req.body.producer,
      keywords: req.body.keywords
    };

    const pdfBytes = await PDFProcessor.updateMetadataToBytes(req.file.buffer, metadata);

    const outputFilename = getOutputFilename(req.body.originalFilename, 'metadata-updated');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/pdf/split
 * Split PDF into separate files
 */
router.post('/split', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const splitDirName = `split-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const outputDir = path.join(UPLOADS_DIR, splitDirName);
    await fs.mkdir(outputDir, { recursive: true });

    const options = {
      splitMode: req.body.splitMode || 'single',
      pagesPerFile: req.body.pagesPerFile || '1',
      pageRange: req.body.pageRange || undefined
    };

    const result = await PDFProcessor.splitPDF(req.file.buffer, outputDir, options);

    res.json({
      success: true,
      ...result,
      downloadUrls: result.files.map(f => `/api/pdf/download/${encodeURIComponent(f)}?dir=${encodeURIComponent(splitDirName)}`)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/pdf/delete-pages
 * Delete specific pages from PDF
 */
router.post('/delete-pages', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const pageIndices = JSON.parse(req.body.pageIndices || '[]');
    if (!Array.isArray(pageIndices) || pageIndices.length === 0) {
      return res.status(400).json({ error: 'No page indices to delete' });
    }

    const pdfBytes = await PDFProcessor.deletePagesTobytes(req.file.buffer, pageIndices);

    const outputFilename = getOutputFilename(req.body.originalFilename, 'deleted');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/pdf/download/:filename
 * Download processed PDF (supports nested paths for split outputs)
 */
router.get('/download/:filename', (req, res) => {
  try {
    const filename = path.basename(req.params.filename);
    let filepath;
    if (req.query.dir) {
      const safeDir = path.basename(String(req.query.dir));
      filepath = path.join(UPLOADS_DIR, safeDir, filename);
    } else {
      filepath = path.join(UPLOADS_DIR, filename);
    }

    // Prevent path traversal attacks (enforce trailing path separator)
    const resolvedPath = path.resolve(filepath);
    const resolvedUploadsDir = path.resolve(UPLOADS_DIR);

    if (!resolvedPath.startsWith(resolvedUploadsDir + path.sep)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (!fsSync.existsSync(resolvedPath)) {
      console.error(`File not found: ${resolvedPath}`);
      return res.status(404).json({ error: 'File not found' });
    }

    const safeDownloadName = filename.replace(/["\r\n]/g, '_');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    res.setHeader('Content-Type', 'application/pdf');

    const fileStream = fsSync.createReadStream(resolvedPath);
    fileStream.pipe(res);

    fileStream.on('error', (err) => {
      console.error('File stream error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to download file' });
      }
    });
  } catch (error) {
    console.error('Download error:', error);
    res.status(500).json({ error: 'Failed to download file' });
  }
});

/**
 * POST /api/pdf/info
 * Get PDF information including page count and dimensions
 */
router.post('/info', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const info = await PDFProcessor.getPDFInfo(req.file.buffer);
    res.json(info);
  } catch (error) {
    console.error('Get info error:', error);
    res.status(500).json({ error: error.message || 'Failed to get PDF info' });
  }
});

/**
 * POST /api/pdf/thumbnails
 * Generate thumbnails for PDF pages
 */
router.post('/thumbnails', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const pageIndices = req.body.pages ? JSON.parse(req.body.pages) : null;
    const maxWidth = req.body.maxWidth ? parseInt(req.body.maxWidth, 10) : 200;

    const thumbnails = await PDFProcessor.generateThumbnails(req.file.buffer, pageIndices, maxWidth);
    res.json({ thumbnails });
  } catch (error) {
    console.error('Generate thumbnails error:', error);
    res.status(500).json({ error: error.message || 'Failed to generate thumbnails' });
  }
});

/**
 * POST /api/pdf/add-page-numbers
 * Add page numbers to PDF
 */
router.post('/add-page-numbers', upload.single('pdf'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const options = {
      position: req.body.position || 'bottom-right',
      format: req.body.format || 'number',
      startNumber: parseInt(req.body.startNumber, 10) || 1,
      pageRange: req.body.pageRange || '',
      fontSize: parseInt(req.body.fontSize, 10) || 12,
      margin: parseInt(req.body.margin, 10) || 20
    };

    const pdfBytes = await PDFProcessor.addPageNumbers(req.file.buffer, options);

    const outputFilename = getOutputFilename(req.body.originalFilename || req.file.originalname, 'numbered');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    console.error('Add page numbers error:', error);
    res.status(500).json({ error: error.message || 'Failed to add page numbers' });
  }
});

/**
 * POST /api/pdf/convert-text
 * Convert PDF to plain text
 */
router.post('/convert-text', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const result = await PDFProcessor.extractText(req.file.buffer);

    res.json({
      success: true,
      text: result.text,
      pageCount: result.pageCount,
      info: result.info
    });
  } catch (error) {
    console.error('Convert to text error:', error);
    res.status(500).json({ error: error.message || 'Failed to convert PDF to text' });
  }
});

/**
 * POST /api/pdf/convert-markdown
 * Convert PDF to Markdown format
 */
router.post('/convert-markdown', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const result = await PDFProcessor.convertToMarkdown(req.file.buffer);

    res.json({
      success: true,
      markdown: result.markdown,
      pageCount: result.pageCount,
      info: result.info
    });
  } catch (error) {
    console.error('Convert to markdown error:', error);
    res.status(500).json({ error: error.message || 'Failed to convert PDF to Markdown' });
  }
});

/**
 * POST /api/pdf/transform-pages
 * Apply reorder + per-page rotation + deletions/extraction in a single pass
 */
router.post('/transform-pages', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const pages = JSON.parse(req.body.pages || '[]');
    if (!Array.isArray(pages) || pages.length === 0) {
      return res.status(400).json({ error: 'At least one page specification is required' });
    }

    const pdfBytes = await PDFProcessor.transformPagesToBytes(req.file.buffer, pages);
    const outputFilename = getOutputFilename(req.body.originalFilename, 'edited');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${outputFilename}"`);
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/pdf/split-zip
 * Split PDF and return all resulting files bundled in a single ZIP archive
 */
router.post('/split-zip', upload.single('file'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file uploaded' });
    }

    const options = {
      splitMode: req.body.splitMode || 'single',
      pagesPerFile: req.body.pagesPerFile || '1',
      pageRange: req.body.pageRange || undefined
    };

    const entries = await PDFProcessor.splitPDFToBuffers(req.file.buffer, options);
    const zipBuffer = createZipBuffer(entries);
    const safeBase = path
      .basename(String(req.body.originalFilename || req.file.originalname || 'document'))
      .replace(/\.pdf$/i, '')
      .replace(/["\r\n\\/:*?<>|]/g, '_')
      .trim() || 'document';

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeBase}-split.zip"`);
    res.send(zipBuffer);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
