import React, { useState, useEffect, useRef, useMemo } from 'react';
import axios from 'axios';
import { useWorkspace } from '../../context/WorkspaceContext';
import { pdfjsLib, renderPageToObjectUrl, revokeObjectUrls } from '../../utils/pdfWorker';
import { extractApiError, downloadBlob, createProgressConfig } from '../../utils/pdfApi';
import ProgressIndicator from '../ProgressIndicator';
import ErrorAlert from '../ErrorAlert';

const BATCH_SIZE = 6;

function PagesStudio({ onTriggerOpenFile }) {
  const { activeFile, commitResultToWorkspace, showToast } = useWorkspace();
  const [pages, setPages] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [lastClickedIdx, setLastClickedIdx] = useState(null);
  const [dragIdx, setDragIdx] = useState(null);
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const urlsRef = useRef([]);

  useEffect(() => {
    let cancelled = false;
    const cleanup = () => {
      revokeObjectUrls(urlsRef.current);
      urlsRef.current = [];
    };

    if (!activeFile) {
      cleanup();
      setPages([]);
      setSelectedIds([]);
      return cleanup;
    }

    const loadPages = async () => {
      cleanup();
      setPages([]);
      setSelectedIds([]);
      setLastClickedIdx(null);
      setLoadingThumbs(true);
      setError(null);

      let pdf = null;
      try {
        const buffer = await activeFile.arrayBuffer();
        if (cancelled) return;
        pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        if (cancelled) return;

        const accumulated = [];
        for (let start = 1; start <= pdf.numPages; start += BATCH_SIZE) {
          if (cancelled) return;
          const end = Math.min(start + BATCH_SIZE - 1, pdf.numPages);
          for (let num = start; num <= end; num++) {
            if (cancelled) return;
            const page = await pdf.getPage(num);
            const { url } = await renderPageToObjectUrl(page, 0.32, 0.74);
            if (cancelled) {
              revokeObjectUrls([url]);
              return;
            }
            urlsRef.current.push(url);
            accumulated.push({
              id: `p-${num - 1}`,
              originalIndex: num - 1,
              pageNumber: num,
              url,
              rotation: 0,
              deleted: false
            });
          }
          setPages([...accumulated]);
          setLoadingThumbs(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError('Failed to render PDF pages');
        }
      } finally {
        if (pdf) pdf.destroy();
        if (!cancelled) setLoadingThumbs(false);
      }
    };

    loadPages();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [activeFile]);

  const keptPages = useMemo(() => pages.filter(p => !p.deleted), [pages]);
  const deletedCount = pages.length - keptPages.length;
  const rotatedCount = useMemo(() => pages.filter(p => p.rotation !== 0 && !p.deleted).length, [pages]);
  const isReordered = useMemo(
    () => pages.some((p, idx) => p.originalIndex !== idx),
    [pages]
  );
  const hasChanges = deletedCount > 0 || rotatedCount > 0 || isReordered;

  const handleCardClick = (e, idx, id) => {
    if (e.shiftKey && lastClickedIdx !== null) {
      const start = Math.min(lastClickedIdx, idx);
      const end = Math.max(lastClickedIdx, idx);
      const rangeIds = pages.slice(start, end + 1).map(p => p.id);
      setSelectedIds(prev => Array.from(new Set([...prev, ...rangeIds])));
    } else {
      setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
      setLastClickedIdx(idx);
    }
  };

  const selectPreset = (mode) => {
    if (mode === 'all') setSelectedIds(pages.map(p => p.id));
    else if (mode === 'none') setSelectedIds([]);
    else if (mode === 'odd') setSelectedIds(pages.filter((_, i) => i % 2 === 0).map(p => p.id));
    else if (mode === 'even') setSelectedIds(pages.filter((_, i) => i % 2 === 1).map(p => p.id));
    else if (mode === 'invert') {
      setSelectedIds(pages.filter(p => !selectedIds.includes(p.id)).map(p => p.id));
    }
  };

  const rotatePage = (id, delta) => {
    setPages(prev =>
      prev.map(p => (p.id === id ? { ...p, rotation: ((p.rotation + delta) % 360 + 360) % 360 } : p))
    );
  };

  const rotateSelected = (delta) => {
    if (selectedIds.length === 0) return;
    setPages(prev =>
      prev.map(p =>
        selectedIds.includes(p.id)
          ? { ...p, rotation: ((p.rotation + delta) % 360 + 360) % 360 }
          : p
      )
    );
  };

  const toggleDeletePage = (id) => {
    setPages(prev => prev.map(p => (p.id === id ? { ...p, deleted: !p.deleted } : p)));
  };

  const deleteSelected = () => {
    if (selectedIds.length === 0) return;
    setPages(prev => prev.map(p => (selectedIds.includes(p.id) ? { ...p, deleted: true } : p)));
    setSelectedIds([]);
  };

  const restoreSelected = () => {
    if (selectedIds.length === 0) return;
    setPages(prev => prev.map(p => (selectedIds.includes(p.id) ? { ...p, deleted: false } : p)));
  };

  const reverseOrder = () => {
    setPages(prev => [...prev].reverse());
  };

  const resetChanges = () => {
    setPages(prev =>
      [...prev]
        .sort((a, b) => a.originalIndex - b.originalIndex)
        .map(p => ({ ...p, rotation: 0, deleted: false }))
    );
    setSelectedIds([]);
  };

  const handleDrop = (dropIdx) => {
    if (dragIdx === null || dragIdx === dropIdx) {
      setDragIdx(null);
      return;
    }
    setPages(prev => {
      const next = [...prev];
      const [moved] = next.splice(dragIdx, 1);
      next.splice(dropIdx, 0, moved);
      return next;
    });
    setDragIdx(null);
  };

  const runTransform = async ({ specs, suffix, label, shouldDownload, commitToStudio }) => {
    if (!activeFile || specs.length === 0) {
      setError('At least one page must be included');
      return;
    }

    setProcessing(true);
    setError(null);
    setProgress(0);

    const formData = new FormData();
    formData.append('file', activeFile);
    formData.append('pages', JSON.stringify(specs));
    formData.append('originalFilename', activeFile.name);

    try {
      const response = await axios.post('/api/pdf/transform-pages', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        responseType: 'blob',
        ...createProgressConfig(setProgress)
      });

      setProgress(100);
      const base = activeFile.name.replace(/\.pdf$/i, '');
      const filename = `${base}-${suffix}.pdf`;

      if (shouldDownload) {
        downloadBlob(response.data, filename);
      }
      if (commitToStudio) {
        await commitResultToWorkspace(response.data, filename, label, 'pages');
      }

      showToast(
        commitToStudio ? `${label} applied to workspace` : `${label} downloaded`,
        'success'
      );
    } catch (err) {
      const msg = await extractApiError(err, 'Failed to process pages');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setProcessing(false);
      setProgress(0);
    }
  };

  const handleApplyToWorkspace = () => {
    const specs = keptPages.map(p => ({ index: p.originalIndex, rotation: p.rotation }));
    runTransform({
      specs,
      suffix: 'edited',
      label: `Edited pages (${specs.length} kept)`,
      shouldDownload: false,
      commitToStudio: true
    });
  };

  const handleExportDownload = () => {
    const specs = keptPages.map(p => ({ index: p.originalIndex, rotation: p.rotation }));
    runTransform({
      specs,
      suffix: 'edited',
      label: `Exported ${specs.length} pages`,
      shouldDownload: true,
      commitToStudio: true
    });
  };

  const handleExtractSelected = () => {
    const selectedSpecs = pages
      .filter(p => selectedIds.includes(p.id) && !p.deleted)
      .map(p => ({ index: p.originalIndex, rotation: p.rotation }));
    if (selectedSpecs.length === 0) {
      setError('Select at least one active page to extract');
      return;
    }
    runTransform({
      specs: selectedSpecs,
      suffix: 'extracted',
      label: `Extracted ${selectedSpecs.length} pages`,
      shouldDownload: true,
      commitToStudio: false
    });
  };

  if (!activeFile) {
    return (
      <div className="studio-split">
        <div className="studio-stage">
          <div className="stage-empty-card">
            <h3>No PDF loaded yet</h3>
            <p>Open or drop a PDF to reorder, rotate, delete, or extract pages on one visual stage.</p>
            <button type="button" className="studio-btn-primary" onClick={onTriggerOpenFile}>
              Open PDF
            </button>
          </div>
        </div>
        <aside className="studio-inspector">
          <div className="inspector-section">
            <h3 className="inspector-heading">Visual Page Stage</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Drag thumbnails to reorder, hover any page to rotate or delete, and Shift+Click to select ranges.
            </p>
          </div>
        </aside>
      </div>
    );
  }

  return (
    <div className="studio-split">
      <ProgressIndicator isLoading={processing} progress={progress} message="Applying page changes..." />

      <div className="studio-stage">
        <div className="stage-header">
          <div className="stage-title-group">
            <h2>Pages</h2>
            <p>Drag to reorder, click or Shift+Click to select, hover a page to rotate or delete.</p>
          </div>
          <div className="stage-toolbar">
            <button type="button" className="stage-chip" onClick={() => selectPreset('all')}>All</button>
            <button type="button" className="stage-chip" onClick={() => selectPreset('odd')}>Odd</button>
            <button type="button" className="stage-chip" onClick={() => selectPreset('even')}>Even</button>
            <button type="button" className="stage-chip" onClick={() => selectPreset('invert')}>Invert</button>
            <button type="button" className="stage-chip" onClick={() => selectPreset('none')} disabled={selectedIds.length === 0}>
              Clear
            </button>
          </div>
        </div>

        <ErrorAlert error={error} onDismiss={() => setError(null)} />

        {loadingThumbs && pages.length === 0 ? (
          <div className="stage-empty-card">
            <div className="spinner" />
            <p>Rendering page thumbnails...</p>
          </div>
        ) : (
          <div className="page-stage-grid">
            {pages.map((page, idx) => {
              const isSelected = selectedIds.includes(page.id);
              return (
                <div
                  key={page.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDrop(idx)}
                  onDragEnd={() => setDragIdx(null)}
                  onClick={(e) => handleCardClick(e, idx, page.id)}
                  className={`stage-page-card ${isSelected ? 'selected' : ''} ${page.deleted ? 'deleted' : ''} ${dragIdx === idx ? 'dragging' : ''}`}
                >
                  <div className="stage-page-thumb-wrap">
                    <img
                      src={page.url}
                      alt={`Page ${page.pageNumber}`}
                      className="stage-page-thumb"
                      style={{ transform: `rotate(${page.rotation}deg)` }}
                    />
                    <div className="stage-page-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="page-mini-btn"
                        onClick={() => rotatePage(page.id, 90)}
                        title="Rotate 90° clockwise"
                      >
                        ↻
                      </button>
                      <button
                        type="button"
                        className={`page-mini-btn ${page.deleted ? '' : 'danger'}`}
                        onClick={() => toggleDeletePage(page.id)}
                        title={page.deleted ? 'Restore page' : 'Delete page'}
                      >
                        {page.deleted ? '↺' : '✕'}
                      </button>
                    </div>
                  </div>
                  <div className="stage-page-meta">
                    <span className="stage-page-num">#{idx + 1}</span>
                    {page.deleted ? (
                      <span className="stage-page-badge deleted">Deleted</span>
                    ) : page.rotation !== 0 ? (
                      <span className="stage-page-badge">{page.rotation}°</span>
                    ) : (
                      <span>Orig {page.pageNumber}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <aside className="studio-inspector">
        <div className="inspector-section">
          <h3 className="inspector-heading">Selection ({selectedIds.length})</h3>
          <div className="stage-toolbar">
            <button
              type="button"
              className="stage-chip"
              disabled={selectedIds.length === 0}
              onClick={() => rotateSelected(90)}
            >
              Rotate +90°
            </button>
            <button
              type="button"
              className="stage-chip"
              disabled={selectedIds.length === 0}
              onClick={() => rotateSelected(-90)}
            >
              Rotate -90°
            </button>
            <button
              type="button"
              className="stage-chip danger"
              disabled={selectedIds.length === 0}
              onClick={deleteSelected}
            >
              Delete Selected
            </button>
            <button
              type="button"
              className="stage-chip"
              disabled={selectedIds.length === 0}
              onClick={restoreSelected}
            >
              Restore
            </button>
          </div>
          <button
            type="button"
            className="studio-btn-secondary studio-btn-full"
            disabled={selectedIds.length === 0 || processing}
            onClick={handleExtractSelected}
          >
            Extract {selectedIds.length || ''} Selected as PDF
          </button>
        </div>

        <div className="inspector-section">
          <h3 className="inspector-heading">Document Order</h3>
          <div className="stage-toolbar">
            <button type="button" className="stage-chip" onClick={reverseOrder}>
              Reverse All
            </button>
            <button type="button" className="stage-chip" onClick={resetChanges} disabled={!hasChanges}>
              Reset Changes
            </button>
          </div>
        </div>

        <div className="inspector-section">
          <h3 className="inspector-heading">Summary</h3>
          <div className="inspector-stat-row">
            <span>Pages kept</span>
            <strong>{keptPages.length} / {pages.length}</strong>
          </div>
          <div className="inspector-stat-row">
            <span>Marked deleted</span>
            <strong>{deletedCount}</strong>
          </div>
          <div className="inspector-stat-row">
            <span>Rotated pages</span>
            <strong>{rotatedCount}</strong>
          </div>
        </div>

        <div className="inspector-footer">
          <button
            type="button"
            className="studio-btn-secondary studio-btn-full"
            disabled={!hasChanges || keptPages.length === 0 || processing}
            onClick={handleApplyToWorkspace}
          >
            Apply & Continue Editing
          </button>
          <button
            type="button"
            className="studio-btn-primary studio-btn-full"
            disabled={keptPages.length === 0 || processing}
            onClick={handleExportDownload}
          >
            Export PDF
          </button>
        </div>
      </aside>
    </div>
  );
}

export default PagesStudio;
