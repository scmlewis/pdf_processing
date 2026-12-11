import React, { useState, useEffect, useRef } from 'react';
import { pdfjsLib, renderPageToObjectUrl, revokeObjectUrls } from '../utils/pdfWorker';
import './PageThumbnailGrid.css';

const BATCH_SIZE = 6;

function PageThumbnailGrid({
  file,
  selectedPages,
  onPageSelect,
  onPagesLoad,
  selectionMode = 'multiple', // 'multiple', 'single', 'range'
  showSelectAll = true,
  disabled = false
}) {
  const [thumbnails, setThumbnails] = useState([]);
  const [loading, setLoading] = useState(false);
  const [totalPages, setTotalPages] = useState(0);
  const [error, setError] = useState(null);
  const urlsRef = useRef([]);
  const onPagesLoadRef = useRef(onPagesLoad);
  onPagesLoadRef.current = onPagesLoad;

  useEffect(() => {
    let cancelled = false;

    const cleanupUrls = () => {
      if (urlsRef.current.length > 0) {
        revokeObjectUrls(urlsRef.current);
        urlsRef.current = [];
      }
    };

    if (!file) {
      cleanupUrls();
      setThumbnails([]);
      setTotalPages(0);
      return cleanupUrls;
    }

    const generateThumbnails = async () => {
      cleanupUrls();
      setThumbnails([]);
      setLoading(true);
      setError(null);

      let pdf = null;
      try {
        const arrayBuffer = await file.arrayBuffer();
        if (cancelled) return;

        pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        if (cancelled) return;

        const pageCount = pdf.numPages;
        setTotalPages(pageCount);

        if (onPagesLoadRef.current) {
          onPagesLoadRef.current(pageCount);
        }

        // Render progressively in small batches so initial pages appear quickly
        const accumulated = [];
        for (let start = 1; start <= pageCount; start += BATCH_SIZE) {
          if (cancelled) return;
          const end = Math.min(start + BATCH_SIZE - 1, pageCount);

          for (let pageNum = start; pageNum <= end; pageNum++) {
            if (cancelled) return;
            const page = await pdf.getPage(pageNum);
            const { url, width, height } = await renderPageToObjectUrl(page, 0.3, 0.72);
            if (cancelled) {
              revokeObjectUrls([url]);
              return;
            }
            urlsRef.current.push(url);
            accumulated.push({
              pageNumber: pageNum,
              dataUrl: url,
              width,
              height
            });
          }

          setThumbnails([...accumulated]);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Error generating thumbnails:', err);
          setError('Failed to generate page previews');
        }
      } finally {
        if (pdf) {
          pdf.destroy();
        }
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    generateThumbnails();

    return () => {
      cancelled = true;
      cleanupUrls();
    };
  }, [file]);

  const handlePageClick = (pageNumber) => {
    if (disabled) return;

    if (selectionMode === 'single') {
      onPageSelect([pageNumber]);
    } else if (selectionMode === 'multiple') {
      const newSelection = selectedPages.includes(pageNumber)
        ? selectedPages.filter(p => p !== pageNumber)
        : [...selectedPages, pageNumber].sort((a, b) => a - b);
      onPageSelect(newSelection);
    }
  };

  const handleSelectAll = () => {
    if (disabled) return;

    const count = totalPages || thumbnails.length;
    if (selectedPages.length === count) {
      onPageSelect([]);
    } else {
      onPageSelect(Array.from({ length: count }, (_, i) => i + 1));
    }
  };

  const isSelected = (pageNumber) => selectedPages.includes(pageNumber);
  const effectiveTotal = totalPages || thumbnails.length;
  const allSelected = effectiveTotal > 0 && selectedPages.length === effectiveTotal;

  if (loading && thumbnails.length === 0) {
    return (
      <div className="thumbnail-grid-loading">
        <div className="spinner"></div>
        <p>Generating page previews...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="thumbnail-grid-error">
        <p>{error}</p>
      </div>
    );
  }

  if (thumbnails.length === 0) {
    return null;
  }

  return (
    <div className="thumbnail-grid-container">
      {showSelectAll && selectionMode === 'multiple' && (
        <div className="thumbnail-grid-header">
          <button
            onClick={handleSelectAll}
            className="select-all-btn"
            disabled={disabled}
          >
            {allSelected ? '✓ Deselect All' : 'Select All'}
          </button>
          <span className="selection-count">
            {selectedPages.length} of {effectiveTotal} selected
            {thumbnails.length < effectiveTotal ? ` (loading ${thumbnails.length}/${effectiveTotal}...)` : ''}
          </span>
        </div>
      )}

      <div className="thumbnail-grid">
        {thumbnails.map((thumb) => (
          <div
            key={thumb.pageNumber}
            className={`thumbnail-item ${isSelected(thumb.pageNumber) ? 'selected' : ''} ${disabled ? 'disabled' : ''}`}
            onClick={() => handlePageClick(thumb.pageNumber)}
          >
            <div className="thumbnail-checkbox">
              {isSelected(thumb.pageNumber) && <span className="checkmark">✓</span>}
            </div>
            <img
              src={thumb.dataUrl}
              alt={`Page ${thumb.pageNumber}`}
              loading="lazy"
              className="thumbnail-image"
            />
            <div className="thumbnail-label">
              {thumb.pageNumber}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default PageThumbnailGrid;
