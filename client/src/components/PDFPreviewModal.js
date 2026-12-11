import React, { useState, useEffect, useRef, useCallback } from 'react';
import { pdfjsLib, renderPageToObjectUrl, revokeObjectUrls } from '../utils/pdfWorker';
import { downloadBlob } from '../utils/pdfApi';
import './PDFPreviewModal.css';

function PDFPreviewModal({ isOpen, onClose, pdfBlob, filename }) {
  const [pageData, setPageData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [scale, setScale] = useState(1.0);
  const pdfDocRef = useRef(null);
  const currentUrlRef = useRef(null);

  const renderPage = useCallback(async (pdf, pageNum, targetScale) => {
    if (!pdf) return;
    setLoading(true);
    try {
      const page = await pdf.getPage(pageNum);
      const { url, width, height } = await renderPageToObjectUrl(page, targetScale, 0.85);

      if (currentUrlRef.current) {
        revokeObjectUrls([currentUrlRef.current]);
      }
      currentUrlRef.current = url;

      setPageData({
        pageNumber: pageNum,
        dataUrl: url,
        width,
        height,
      });
    } catch (error) {
      console.error('Error rendering page:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const cleanup = () => {
      if (currentUrlRef.current) {
        revokeObjectUrls([currentUrlRef.current]);
        currentUrlRef.current = null;
      }
      if (pdfDocRef.current) {
        pdfDocRef.current.destroy();
        pdfDocRef.current = null;
      }
    };

    if (!isOpen || !pdfBlob) {
      cleanup();
      setPageData(null);
      setCurrentPage(1);
      setTotalPages(0);
      setScale(1.0);
      return cleanup;
    }

    const loadPDF = async () => {
      setLoading(true);
      try {
        const arrayBuffer = await pdfBlob.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        if (cancelled) {
          pdf.destroy();
          return;
        }
        pdfDocRef.current = pdf;
        setTotalPages(pdf.numPages);
        setCurrentPage(1);
        setScale(1.0);
        await renderPage(pdf, 1, 1.0);
      } catch (error) {
        console.error('Error loading PDF preview:', error);
        setLoading(false);
      }
    };

    loadPDF();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [isOpen, pdfBlob, renderPage]);

  const handlePageChange = async (newPage) => {
    if (newPage < 1 || newPage > totalPages || !pdfDocRef.current) return;
    setCurrentPage(newPage);
    await renderPage(pdfDocRef.current, newPage, scale);
  };

  const handleZoomIn = async () => {
    const newScale = Math.min(scale + 0.25, 3.0);
    setScale(newScale);
    if (pdfDocRef.current) {
      await renderPage(pdfDocRef.current, currentPage, newScale);
    }
  };

  const handleZoomOut = async () => {
    const newScale = Math.max(scale - 0.25, 0.5);
    setScale(newScale);
    if (pdfDocRef.current) {
      await renderPage(pdfDocRef.current, currentPage, newScale);
    }
  };

  const handleDownload = () => {
    if (!pdfBlob) return;
    downloadBlob(pdfBlob, filename);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="pdf-preview-modal-overlay" onClick={onClose}>
      <div className="pdf-preview-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Preview: {filename}</h3>
          <button className="close-btn" onClick={onClose} title="Close">
            ✕
          </button>
        </div>

        <div className="modal-toolbar">
          <div className="page-controls">
            <button
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage <= 1 || loading}
              title="Previous page"
            >
              ⬅
            </button>
            <span className="page-info">
              Page {currentPage} of {totalPages}
            </span>
            <button
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage >= totalPages || loading}
              title="Next page"
            >
              ➡
            </button>
          </div>

          <div className="zoom-controls">
            <button
              onClick={handleZoomOut}
              disabled={scale <= 0.5 || loading}
              title="Zoom out"
            >
              🔍−
            </button>
            <span className="zoom-level">{Math.round(scale * 100)}%</span>
            <button
              onClick={handleZoomIn}
              disabled={scale >= 3.0 || loading}
              title="Zoom in"
            >
              🔍+
            </button>
          </div>
        </div>

        <div className="modal-content">
          {loading ? (
            <div className="preview-loading">
              <div className="spinner"></div>
              <p>Loading preview...</p>
            </div>
          ) : pageData ? (
            <div className="preview-page">
              <img
                src={pageData.dataUrl}
                alt={`Page ${currentPage}`}
                className="page-image"
              />
            </div>
          ) : (
            <div className="preview-empty">
              <p>No preview available</p>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={handleDownload}>
            ⬇ Download PDF
          </button>
        </div>
      </div>
    </div>
  );
}

export default PDFPreviewModal;
