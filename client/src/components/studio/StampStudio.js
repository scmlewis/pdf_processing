import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useWorkspace } from '../../context/WorkspaceContext';
import { pdfjsLib, renderPageToObjectUrl, revokeObjectUrls } from '../../utils/pdfWorker';
import { extractApiError, downloadBlob, createProgressConfig } from '../../utils/pdfApi';
import ProgressIndicator from '../ProgressIndicator';
import ErrorAlert from '../ErrorAlert';

function StampStudio({ onTriggerOpenFile }) {
  const { activeFile, commitResultToWorkspace, showToast } = useWorkspace();
  const [subMode, setSubMode] = useState('watermark'); // 'watermark' | 'numbers'

  // Watermark settings
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmFontSize, setWmFontSize] = useState(56);
  const [wmOpacity, setWmOpacity] = useState(0.3);
  const [wmAngle, setWmAngle] = useState(-45);

  // Page numbers settings
  const [numPosition, setNumPosition] = useState('bottom-right');
  const [numFormat, setNumFormat] = useState('number');
  const [numStart, setNumStart] = useState(1);
  const [numRange, setNumRange] = useState('');
  const [numFontSize, setNumFontSize] = useState(12);
  const [numMargin, setNumMargin] = useState(24);

  // Live Page 1 preview state
  const [previewUrl, setPreviewUrl] = useState(null);
  const [pageDims, setPageDims] = useState({ width: 612, height: 792, totalPages: 1 });
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const urlRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const cleanup = () => {
      if (urlRef.current) {
        revokeObjectUrls([urlRef.current]);
        urlRef.current = null;
      }
    };

    if (!activeFile) {
      cleanup();
      setPreviewUrl(null);
      return cleanup;
    }

    const loadFirstPage = async () => {
      cleanup();
      let pdf = null;
      try {
        const buffer = await activeFile.arrayBuffer();
        if (cancelled) return;
        pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        if (cancelled) return;
        const page = await pdf.getPage(1);
        const origViewport = page.getViewport({ scale: 1 });
        const { url } = await renderPageToObjectUrl(page, 1.15, 0.86);
        if (cancelled) {
          revokeObjectUrls([url]);
          return;
        }
        urlRef.current = url;
        setPreviewUrl(url);
        setPageDims({
          width: origViewport.width,
          height: origViewport.height,
          totalPages: pdf.numPages
        });
      } catch {
        if (!cancelled) setError('Could not render live page preview');
      } finally {
        if (pdf) pdf.destroy();
      }
    };

    loadFirstPage();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [activeFile]);

  const getSamplePageNumberText = () => {
    if (numFormat === 'page-of-total') return `Page ${numStart} of ${pageDims.totalPages}`;
    if (numFormat === 'page-number') return `Page ${numStart}`;
    return `${numStart}`;
  };

  const getNumberOverlayStyle = () => {
    const marginPctX = `${Math.min(18, (numMargin / pageDims.width) * 100)}%`;
    const marginPctY = `${Math.min(18, (numMargin / pageDims.height) * 100)}%`;
    const style = { fontSize: `${Math.max(9, numFontSize * 0.85)}px` };

    if (numPosition.startsWith('top')) style.top = marginPctY;
    else style.bottom = marginPctY;

    if (numPosition.endsWith('left')) style.left = marginPctX;
    else if (numPosition.endsWith('right')) style.right = marginPctX;
    else {
      style.left = '50%';
      style.transform = 'translateX(-50%)';
    }
    return style;
  };

  const handleApply = async (shouldDownload) => {
    if (!activeFile) return;
    setProcessing(true);
    setError(null);
    setProgress(0);

    try {
      const formData = new FormData();
      let endpoint;
      let suffix;
      let actionLabel;

      if (subMode === 'watermark') {
        endpoint = '/api/pdf/watermark';
        suffix = 'watermarked';
        actionLabel = `Watermark "${wmText}"`;
        formData.append('file', activeFile);
        formData.append('text', wmText);
        formData.append('fontSize', wmFontSize);
        formData.append('opacity', wmOpacity);
        formData.append('angle', wmAngle);
        formData.append('originalFilename', activeFile.name);
      } else {
        endpoint = '/api/pdf/add-page-numbers';
        suffix = 'numbered';
        actionLabel = 'Added page numbers';
        formData.append('pdf', activeFile);
        formData.append('position', numPosition);
        formData.append('format', numFormat);
        formData.append('startNumber', numStart);
        formData.append('pageRange', numRange);
        formData.append('fontSize', numFontSize);
        formData.append('margin', numMargin);
        formData.append('originalFilename', activeFile.name);
      }

      const response = await axios.post(endpoint, formData, {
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
      await commitResultToWorkspace(response.data, filename, actionLabel, subMode);
      showToast(`${actionLabel} applied`, 'success');
    } catch (err) {
      const msg = await extractApiError(err, 'Failed to apply stamp');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setProcessing(false);
      setProgress(0);
    }
  };

  if (!activeFile) {
    return (
      <div className="studio-split">
        <div className="studio-stage">
          <div className="stage-empty-card">
            <h3>No PDF loaded yet</h3>
            <p>Open a PDF to preview watermarks and page numbers live before exporting.</p>
            <button type="button" className="studio-btn-primary" onClick={onTriggerOpenFile}>
              Open PDF
            </button>
          </div>
        </div>
        <aside className="studio-inspector">
          <div className="inspector-section">
            <h3 className="inspector-heading">Live Stamp Preview</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Adjust watermark angle, opacity, and page number placement directly over Page 1.
            </p>
          </div>
        </aside>
      </div>
    );
  }

  return (
    <div className="studio-split">
      <ProgressIndicator
        isLoading={processing}
        progress={progress}
        message={subMode === 'watermark' ? 'Applying watermark...' : 'Adding page numbers...'}
      />

      <div className="studio-stage">
        <div className="stage-header">
          <div className="stage-title-group">
            <h2>Stamp & Numbering</h2>
            <p>Live preview on Page 1 of {pageDims.totalPages}. Changes apply across your document.</p>
          </div>
        </div>

        <ErrorAlert error={error} onDismiss={() => setError(null)} />

        <div className="stamp-canvas-shell">
          {previewUrl ? (
            <div className="stamp-page-frame">
              <img src={previewUrl} alt="Page 1 live preview" className="stamp-page-img" />
              {subMode === 'watermark' && wmText.trim() && (
                <div className="stamp-watermark-overlay">
                  <span
                    className="stamp-watermark-text"
                    style={{
                      fontSize: `${Math.max(14, wmFontSize * 0.72)}px`,
                      opacity: wmOpacity,
                      transform: `rotate(${-wmAngle}deg)`
                    }}
                  >
                    {wmText}
                  </span>
                </div>
              )}
              {subMode === 'numbers' && (
                <span className="stamp-pagenum-overlay" style={getNumberOverlayStyle()}>
                  {getSamplePageNumberText()}
                </span>
              )}
            </div>
          ) : (
            <p style={{ color: 'var(--text-muted)' }}>Rendering live preview...</p>
          )}
        </div>
      </div>

      <aside className="studio-inspector">
        <div className="inspector-section">
          <div className="segmented-control">
            <button
              type="button"
              className={`segmented-btn ${subMode === 'watermark' ? 'active' : ''}`}
              onClick={() => setSubMode('watermark')}
            >
              Watermark
            </button>
            <button
              type="button"
              className={`segmented-btn ${subMode === 'numbers' ? 'active' : ''}`}
              onClick={() => setSubMode('numbers')}
            >
              Page Numbers
            </button>
          </div>
        </div>

        {subMode === 'watermark' ? (
          <div className="inspector-section">
            <div className="inspector-field">
              <label>Watermark Text</label>
              <input
                type="text"
                className="inspector-input"
                value={wmText}
                onChange={(e) => setWmText(e.target.value)}
                placeholder="CONFIDENTIAL"
              />
            </div>

            <div className="inspector-field">
              <label>
                <span>Font Size</span>
                <span>{wmFontSize} pt</span>
              </label>
              <input
                type="range"
                min="20"
                max="100"
                value={wmFontSize}
                onChange={(e) => setWmFontSize(parseInt(e.target.value, 10))}
                className="slider"
              />
            </div>

            <div className="inspector-field">
              <label>
                <span>Opacity</span>
                <span>{Math.round(wmOpacity * 100)}%</span>
              </label>
              <input
                type="range"
                min="0.05"
                max="1"
                step="0.05"
                value={wmOpacity}
                onChange={(e) => setWmOpacity(parseFloat(e.target.value))}
                className="slider"
              />
            </div>

            <div className="inspector-field">
              <label>
                <span>Angle</span>
                <span>{wmAngle}°</span>
              </label>
              <input
                type="range"
                min="-90"
                max="90"
                step="5"
                value={wmAngle}
                onChange={(e) => setWmAngle(parseInt(e.target.value, 10))}
                className="slider"
              />
            </div>
          </div>
        ) : (
          <div className="inspector-section">
            <div className="inspector-field">
              <label>Position</label>
              <select
                className="inspector-select"
                value={numPosition}
                onChange={(e) => setNumPosition(e.target.value)}
              >
                <option value="top-left">Top Left</option>
                <option value="top-center">Top Center</option>
                <option value="top-right">Top Right</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="bottom-center">Bottom Center</option>
                <option value="bottom-right">Bottom Right</option>
              </select>
            </div>

            <div className="inspector-field">
              <label>Format</label>
              <select
                className="inspector-select"
                value={numFormat}
                onChange={(e) => setNumFormat(e.target.value)}
              >
                <option value="number">1, 2, 3...</option>
                <option value="page-number">Page 1, Page 2...</option>
                <option value="page-of-total">Page 1 of {pageDims.totalPages}</option>
              </select>
            </div>

            <div className="inspector-field">
              <label>Start Number</label>
              <input
                type="number"
                min="1"
                className="inspector-input"
                value={numStart}
                onChange={(e) => setNumStart(Math.max(1, parseInt(e.target.value, 10) || 1))}
              />
            </div>

            <div className="inspector-field">
              <label>Page Range (optional)</label>
              <input
                type="text"
                className="inspector-input"
                value={numRange}
                onChange={(e) => setNumRange(e.target.value)}
                placeholder="Leave blank for all pages"
              />
            </div>

            <div className="inspector-field">
              <label>
                <span>Font Size</span>
                <span>{numFontSize} pt</span>
              </label>
              <input
                type="range"
                min="8"
                max="24"
                value={numFontSize}
                onChange={(e) => setNumFontSize(parseInt(e.target.value, 10))}
                className="slider"
              />
            </div>

            <div className="inspector-field">
              <label>
                <span>Margin</span>
                <span>{numMargin} pt</span>
              </label>
              <input
                type="range"
                min="10"
                max="60"
                value={numMargin}
                onChange={(e) => setNumMargin(parseInt(e.target.value, 10))}
                className="slider"
              />
            </div>
          </div>
        )}

        <div className="inspector-footer">
          <button
            type="button"
            className="studio-btn-secondary studio-btn-full"
            disabled={processing || (subMode === 'watermark' && !wmText.trim())}
            onClick={() => handleApply(false)}
          >
            Apply & Continue Editing
          </button>
          <button
            type="button"
            className="studio-btn-primary studio-btn-full"
            disabled={processing || (subMode === 'watermark' && !wmText.trim())}
            onClick={() => handleApply(true)}
          >
            Apply & Download PDF
          </button>
        </div>
      </aside>
    </div>
  );
}

export default StampStudio;
