import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useWorkspace } from '../../context/WorkspaceContext';
import { pdfjsLib } from '../../utils/pdfWorker';
import { extractApiError, downloadBlob, createProgressConfig } from '../../utils/pdfApi';
import ProgressIndicator from '../ProgressIndicator';
import ErrorAlert from '../ErrorAlert';

function SplitStudio({ onTriggerOpenFile }) {
  const { activeFile, showToast } = useWorkspace();
  const [splitMode, setSplitMode] = useState('single'); // 'single' | 'multi' | 'range'
  const [pagesPerFile, setPagesPerFile] = useState('2');
  const [pageRange, setPageRange] = useState('1-3');
  const [pageCount, setPageCount] = useState(null);
  const [splitResult, setSplitResult] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setSplitResult(null);
    if (!activeFile) {
      setPageCount(null);
      return;
    }

    const inspect = async () => {
      let pdf = null;
      try {
        const buffer = await activeFile.arrayBuffer();
        pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        if (!cancelled) {
          setPageCount(pdf.numPages);
          setPageRange(`1-${pdf.numPages}`);
        }
      } catch {
        if (!cancelled) setPageCount(null);
      } finally {
        if (pdf) pdf.destroy();
      }
    };
    inspect();
    return () => { cancelled = true; };
  }, [activeFile]);

  const buildFormData = () => {
    const formData = new FormData();
    formData.append('file', activeFile);
    formData.append('originalFilename', activeFile.name);
    formData.append('splitMode', splitMode);
    if (splitMode === 'single') formData.append('pagesPerFile', '1');
    else if (splitMode === 'multi') formData.append('pagesPerFile', pagesPerFile);
    else formData.append('pageRange', pageRange);
    return formData;
  };

  const handleDownloadZip = async () => {
    if (!activeFile) return;
    setProcessing(true);
    setError(null);
    setProgress(0);

    try {
      const response = await axios.post('/api/pdf/split-zip', buildFormData(), {
        headers: { 'Content-Type': 'multipart/form-data' },
        responseType: 'blob',
        ...createProgressConfig(setProgress)
      });

      setProgress(100);
      const base = activeFile.name.replace(/\.pdf$/i, '');
      downloadBlob(response.data, `${base}-split.zip`);
      showToast('Split ZIP downloaded!', 'success');
    } catch (err) {
      const msg = await extractApiError(err, 'Failed to create ZIP archive');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setProcessing(false);
      setProgress(0);
    }
  };

  const handleSplitIndividual = async () => {
    if (!activeFile) return;
    setProcessing(true);
    setError(null);
    setProgress(0);

    try {
      const response = await axios.post('/api/pdf/split', buildFormData(), {
        headers: { 'Content-Type': 'multipart/form-data' },
        ...createProgressConfig(setProgress)
      });
      setProgress(100);
      setSplitResult(response.data);
      showToast(`Split into ${response.data.files.length} file(s)`, 'success');
    } catch (err) {
      const msg = await extractApiError(err, 'Failed to split PDF');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setProcessing(false);
      setProgress(0);
    }
  };

  const estimatedOutputs = () => {
    if (!pageCount) return '—';
    if (splitMode === 'single') return `${pageCount} PDFs`;
    if (splitMode === 'multi') return `${Math.ceil(pageCount / Math.max(1, parseInt(pagesPerFile, 10) || 1))} PDFs`;
    return '1 PDF';
  };

  if (!activeFile) {
    return (
      <div className="studio-split">
        <div className="studio-stage">
          <div className="stage-empty-card">
            <h3>No PDF loaded yet</h3>
            <p>Open a PDF to split into single pages, multi-page chunks, or custom ranges with one-click ZIP export.</p>
            <button type="button" className="studio-btn-primary" onClick={onTriggerOpenFile}>
              Open PDF
            </button>
          </div>
        </div>
        <aside className="studio-inspector">
          <div className="inspector-section">
            <h3 className="inspector-heading">Split & ZIP</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Download every split part bundled in a single ZIP archive or pick individual files.
            </p>
          </div>
        </aside>
      </div>
    );
  }

  return (
    <div className="studio-split">
      <ProgressIndicator isLoading={processing} progress={progress} message="Splitting PDF..." />

      <div className="studio-stage">
        <div className="stage-header">
          <div className="stage-title-group">
            <h2>Split PDF</h2>
            <p>Bundle all split files into one ZIP archive or download individual parts.</p>
          </div>
        </div>

        <ErrorAlert error={error} onDismiss={() => setError(null)} />

        {splitResult ? (
          <div className="merge-file-list">
            {splitResult.files.map((name, idx) => (
              <div key={name + idx} className="merge-file-row" style={{ cursor: 'default' }}>
                <span className="merge-file-index">{idx + 1}</span>
                <div className="merge-file-info">
                  <strong>{name}</strong>
                  <span>Ready to download</span>
                </div>
                <a
                  href={splitResult.downloadUrls[idx]}
                  download={name}
                  className="studio-btn-secondary"
                  style={{ padding: '6px 12px', fontSize: '0.8rem', textDecoration: 'none' }}
                >
                  Download
                </a>
              </div>
            ))}
          </div>
        ) : (
          <div className="stage-empty-card">
            <h3>{pageCount ? `${pageCount} pages ready to split` : activeFile.name}</h3>
            <p>Choose your split mode in the inspector, then download everything in one ZIP or generate individual links.</p>
          </div>
        )}
      </div>

      <aside className="studio-inspector">
        <div className="inspector-section">
          <h3 className="inspector-heading">Split Mode</h3>
          <div className="inspector-field">
            <label>Strategy</label>
            <select
              className="inspector-select"
              value={splitMode}
              onChange={(e) => setSplitMode(e.target.value)}
            >
              <option value="single">Single Page (1 page per PDF)</option>
              <option value="multi">Fixed Chunks (N pages per PDF)</option>
              <option value="range">Custom Page Range</option>
            </select>
          </div>

          {splitMode === 'multi' && (
            <div className="inspector-field">
              <label>Pages Per File</label>
              <input
                type="number"
                min="1"
                max={pageCount || 999}
                className="inspector-input"
                value={pagesPerFile}
                onChange={(e) => setPagesPerFile(e.target.value)}
              />
            </div>
          )}

          {splitMode === 'range' && (
            <div className="inspector-field">
              <label>Page Range</label>
              <input
                type="text"
                className="inspector-input"
                value={pageRange}
                onChange={(e) => setPageRange(e.target.value)}
                placeholder="e.g., 1-5, 8, 10-12"
              />
            </div>
          )}
        </div>

        <div className="inspector-section">
          <h3 className="inspector-heading">Output</h3>
          <div className="inspector-stat-row">
            <span>Source pages</span>
            <strong>{pageCount || '—'}</strong>
          </div>
          <div className="inspector-stat-row">
            <span>Estimated files</span>
            <strong>{estimatedOutputs()}</strong>
          </div>
        </div>

        <div className="inspector-footer">
          <button
            type="button"
            className="studio-btn-secondary studio-btn-full"
            disabled={processing}
            onClick={handleSplitIndividual}
          >
            List Individual Files
          </button>
          <button
            type="button"
            className="studio-btn-primary studio-btn-full"
            disabled={processing}
            onClick={handleDownloadZip}
          >
            Download All as ZIP
          </button>
        </div>
      </aside>
    </div>
  );
}

export default SplitStudio;
