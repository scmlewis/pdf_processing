import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useWorkspace } from '../../context/WorkspaceContext';
import { extractApiError, downloadBlob, createProgressConfig, getAppSettings } from '../../utils/pdfApi';
import { formatFileSize } from '../../utils/fileValidation';
import ProgressIndicator from '../ProgressIndicator';
import ErrorAlert from '../ErrorAlert';

function OptimizeStudio({ onTriggerOpenFile }) {
  const { activeFile, commitResultToWorkspace, showToast } = useWorkspace();
  const [subMode, setSubMode] = useState('compress'); // 'compress' | 'metadata'

  // Compress state
  const [quality, setQuality] = useState(() => getAppSettings().defaultCompression || 'medium');
  const [stripMetadata, setStripMetadata] = useState(false);
  const [compressStats, setCompressStats] = useState(null);

  // Metadata state
  const [metaLoaded, setMetaLoaded] = useState(false);
  const [metaInfo, setMetaInfo] = useState(null);
  const [formValues, setFormValues] = useState({
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: ''
  });

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  // Auto-load metadata when activeFile changes
  useEffect(() => {
    let cancelled = false;
    setCompressStats(null);
    setMetaLoaded(false);
    setMetaInfo(null);

    if (!activeFile) return;

    const fetchMeta = async () => {
      try {
        const fd = new FormData();
        fd.append('file', activeFile);
        const res = await axios.post('/api/pdf/metadata', fd, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        if (!cancelled && res.data?.metadata) {
          const md = res.data.metadata;
          setMetaInfo(md);
          setFormValues({
            title: md.title || '',
            author: md.author || '',
            subject: md.subject || '',
            keywords: md.keywords || '',
            creator: md.creator || '',
            producer: md.producer || ''
          });
          setMetaLoaded(true);
        }
      } catch {
        // Non-fatal
      }
    };

    fetchMeta();
    return () => { cancelled = true; };
  }, [activeFile]);

  const handleCompress = async (shouldDownload) => {
    if (!activeFile) return;
    setProcessing(true);
    setError(null);
    setProgress(0);

    const formData = new FormData();
    formData.append('file', activeFile);
    formData.append('originalFilename', activeFile.name);
    formData.append('quality', quality);
    formData.append('stripMetadata', String(stripMetadata || quality === 'low'));

    try {
      const response = await axios.post('/api/pdf/compress', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        responseType: 'blob',
        ...createProgressConfig(setProgress)
      });

      setProgress(100);
      const base = activeFile.name.replace(/\.pdf$/i, '');
      const filename = `${base}-compressed.pdf`;
      const saved = activeFile.size - response.data.size;
      const pct = activeFile.size > 0 ? ((saved / activeFile.size) * 100).toFixed(1) : '0.0';

      setCompressStats({
        before: activeFile.size,
        after: response.data.size,
        saved,
        pct
      });

      if (shouldDownload) downloadBlob(response.data, filename);
      await commitResultToWorkspace(response.data, filename, `Compressed (${quality})`, 'compress');
      showToast('PDF optimized successfully', 'success');
    } catch (err) {
      const msg = await extractApiError(err, 'Failed to compress PDF');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setProcessing(false);
      setProgress(0);
    }
  };

  const handleSaveMetadata = async (shouldDownload) => {
    if (!activeFile) return;
    setProcessing(true);
    setError(null);
    setProgress(0);

    const formData = new FormData();
    formData.append('file', activeFile);
    formData.append('originalFilename', activeFile.name);
    Object.entries(formValues).forEach(([k, v]) => formData.append(k, v));

    try {
      const response = await axios.post('/api/pdf/update-metadata', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        responseType: 'blob',
        ...createProgressConfig(setProgress)
      });

      setProgress(100);
      const base = activeFile.name.replace(/\.pdf$/i, '');
      const filename = `${base}-metadata.pdf`;

      if (shouldDownload) downloadBlob(response.data, filename);
      await commitResultToWorkspace(response.data, filename, 'Updated metadata', 'metadata');
      showToast('Metadata saved to workspace', 'success');
    } catch (err) {
      const msg = await extractApiError(err, 'Failed to update metadata');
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
            <p>Open a PDF to optimize file size or inspect and edit document metadata.</p>
            <button type="button" className="studio-btn-primary" onClick={onTriggerOpenFile}>
              Open PDF
            </button>
          </div>
        </div>
        <aside className="studio-inspector">
          <div className="inspector-section">
            <h3 className="inspector-heading">Optimize & Metadata</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Trim object streams, scrub sensitive metadata, or edit PDF properties.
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
        message={subMode === 'compress' ? 'Optimizing PDF...' : 'Saving metadata...'}
      />

      <div className="studio-stage">
        <div className="stage-header">
          <div className="stage-title-group">
            <h2>Optimize & Metadata</h2>
            <p>Inspect document metrics, compress streams, or update PDF properties.</p>
          </div>
        </div>

        <ErrorAlert error={error} onDismiss={() => setError(null)} />

        <div className="metadata-display" style={{ marginTop: 0 }}>
          <h3>Document Overview</h3>
          <div className="metadata-grid">
            <div className="metadata-item">
              <strong>File Size</strong>
              <span>{formatFileSize(activeFile.size)}</span>
            </div>
            <div className="metadata-item">
              <strong>Pages</strong>
              <span>{metaInfo ? metaInfo.pageCount : 'Reading...'}</span>
            </div>
            <div className="metadata-item">
              <strong>Title</strong>
              <span>{formValues.title || 'Untitled'}</span>
            </div>
            <div className="metadata-item">
              <strong>Author</strong>
              <span>{formValues.author || 'None'}</span>
            </div>
          </div>

          {compressStats && (
            <div style={{ marginTop: '14px', padding: '12px', borderRadius: '8px', background: 'var(--primary-light)', color: 'var(--text-primary)' }}>
              <strong>Result:</strong> {formatFileSize(compressStats.before)} → {formatFileSize(compressStats.after)}{' '}
              ({compressStats.saved > 0 ? `saved ${compressStats.pct}%` : 'already compact'})
            </div>
          )}

          {metaInfo?.pages?.length > 0 && (
            <div className="pages-info">
              <h4>Page Dimensions</h4>
              <table>
                <thead>
                  <tr>
                    <th>Page</th>
                    <th>Width</th>
                    <th>Height</th>
                  </tr>
                </thead>
                <tbody>
                  {metaInfo.pages.slice(0, 8).map((p) => (
                    <tr key={p.index}>
                      <td>{p.index + 1}</td>
                      <td>{p.width.toFixed(0)} pt</td>
                      <td>{p.height.toFixed(0)} pt</td>
                    </tr>
                  ))}
                  {metaInfo.pages.length > 8 && (
                    <tr>
                      <td colSpan="3">... and {metaInfo.pages.length - 8} more pages</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <aside className="studio-inspector">
        <div className="inspector-section">
          <div className="segmented-control">
            <button
              type="button"
              className={`segmented-btn ${subMode === 'compress' ? 'active' : ''}`}
              onClick={() => setSubMode('compress')}
            >
              Compress
            </button>
            <button
              type="button"
              className={`segmented-btn ${subMode === 'metadata' ? 'active' : ''}`}
              onClick={() => setSubMode('metadata')}
            >
              Metadata
            </button>
          </div>
        </div>

        {subMode === 'compress' ? (
          <div className="inspector-section">
            <div className="inspector-field">
              <label>Compression Level</label>
              <select
                className="inspector-select"
                value={quality}
                onChange={(e) => setQuality(e.target.value)}
              >
                <option value="high">High Quality (Object streams)</option>
                <option value="medium">Medium (Balanced)</option>
                <option value="low">Maximum (Streams + strip metadata)</option>
              </select>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={stripMetadata || quality === 'low'}
                disabled={quality === 'low'}
                onChange={(e) => setStripMetadata(e.target.checked)}
              />
              Strip document metadata
            </label>
          </div>
        ) : (
          <div className="inspector-section">
            {!metaLoaded && (
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Loading existing metadata...</p>
            )}
            {[
              ['title', 'Title', 'Document title'],
              ['author', 'Author', 'Author name'],
              ['subject', 'Subject', 'Subject'],
              ['keywords', 'Keywords', 'comma, separated, tags'],
              ['creator', 'Creator', 'Creator app'],
              ['producer', 'Producer', 'PDF producer']
            ].map(([key, label, placeholder]) => (
              <div className="inspector-field" key={key}>
                <label>{label}</label>
                <input
                  type="text"
                  className="inspector-input"
                  value={formValues[key]}
                  onChange={(e) => setFormValues(prev => ({ ...prev, [key]: e.target.value }))}
                  placeholder={placeholder}
                />
              </div>
            ))}
          </div>
        )}

        <div className="inspector-footer">
          <button
            type="button"
            className="studio-btn-secondary studio-btn-full"
            disabled={processing}
            onClick={() => (subMode === 'compress' ? handleCompress(false) : handleSaveMetadata(false))}
          >
            Apply & Continue Editing
          </button>
          <button
            type="button"
            className="studio-btn-primary studio-btn-full"
            disabled={processing}
            onClick={() => (subMode === 'compress' ? handleCompress(true) : handleSaveMetadata(true))}
          >
            {subMode === 'compress' ? 'Compress & Download' : 'Save & Download'}
          </button>
        </div>
      </aside>
    </div>
  );
}

export default OptimizeStudio;
