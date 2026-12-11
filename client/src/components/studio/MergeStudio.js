import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useWorkspace } from '../../context/WorkspaceContext';
import { extractApiError, downloadBlob, createProgressConfig } from '../../utils/pdfApi';
import { formatFileSize } from '../../utils/fileValidation';
import ProgressIndicator from '../ProgressIndicator';
import ErrorAlert from '../ErrorAlert';

function MergeStudio() {
  const { activeFile, queuedMergeFiles, setQueuedMergeFiles, commitResultToWorkspace, setActiveMode, showToast } = useWorkspace();
  const [files, setFiles] = useState(() => {
    if (queuedMergeFiles?.length > 0) return queuedMergeFiles;
    return activeFile ? [activeFile] : [];
  });
  const [dragIdx, setDragIdx] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const addInputRef = useRef(null);

  useEffect(() => {
    if (queuedMergeFiles?.length > 0) {
      setFiles(queuedMergeFiles);
    } else if (activeFile && files.length === 0) {
      setFiles([activeFile]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queuedMergeFiles, activeFile]);

  const handleAddFiles = (e) => {
    const incoming = Array.from(e.target.files || []).filter(
      f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (incoming.length > 0) {
      setFiles(prev => {
        const next = [...prev, ...incoming];
        setQueuedMergeFiles(next);
        return next;
      });
      setError(null);
    }
    e.target.value = '';
  };

  const removeFile = (idx) => {
    setFiles(prev => {
      const next = prev.filter((_, i) => i !== idx);
      setQueuedMergeFiles(next);
      return next;
    });
  };

  const moveFile = (from, to) => {
    if (to < 0 || to >= files.length || from === to) return;
    setFiles(prev => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      setQueuedMergeFiles(next);
      return next;
    });
  };

  const totalSize = files.reduce((sum, f) => sum + (f.size || 0), 0);

  const handleMerge = async (shouldDownload, openInPages) => {
    if (files.length < 2) {
      setError('Add at least 2 PDF files to merge');
      return;
    }

    setProcessing(true);
    setError(null);
    setProgress(0);

    const formData = new FormData();
    files.forEach(f => formData.append('files', f));
    formData.append('originalFilename', files[0].name);

    try {
      const response = await axios.post('/api/pdf/combine', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        responseType: 'blob',
        ...createProgressConfig(setProgress)
      });

      setProgress(100);
      const base = files[0].name.replace(/\.pdf$/i, '');
      const filename = `${base}-combined.pdf`;

      if (shouldDownload) {
        downloadBlob(response.data, filename);
      }
      await commitResultToWorkspace(response.data, filename, `Merged ${files.length} PDFs`, 'combine');
      showToast(`Merged ${files.length} PDFs successfully`, 'success');
      if (openInPages) {
        setActiveMode('pages');
      }
    } catch (err) {
      const msg = await extractApiError(err, 'Failed to merge PDFs');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setProcessing(false);
      setProgress(0);
    }
  };

  return (
    <div className="studio-split">
      <ProgressIndicator isLoading={processing} progress={progress} message="Merging PDFs..." />

      <input
        ref={addInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        onChange={handleAddFiles}
        style={{ display: 'none' }}
      />

      <div className="studio-stage">
        <div className="stage-header">
          <div className="stage-title-group">
            <h2>Merge PDFs</h2>
            <p>Drag rows to set the merge order. Add up to 50 files.</p>
          </div>
          <div className="stage-toolbar">
            <button type="button" className="studio-btn-secondary" onClick={() => addInputRef.current?.click()}>
              Add PDFs
            </button>
          </div>
        </div>

        <ErrorAlert error={error} onDismiss={() => setError(null)} />

        {files.length === 0 ? (
          <div className="stage-empty-card">
            <h3>Add PDFs to merge</h3>
            <p>Select two or more documents, drag them into the exact order you want, and combine them into one file.</p>
            <button type="button" className="studio-btn-primary" onClick={() => addInputRef.current?.click()}>
              Select PDF Files
            </button>
          </div>
        ) : (
          <div className="merge-file-list">
            {files.map((file, idx) => (
              <div
                key={`${file.name}-${file.size}-${idx}`}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null) moveFile(dragIdx, idx);
                  setDragIdx(null);
                }}
                onDragEnd={() => setDragIdx(null)}
                className="merge-file-row"
              >
                <span className="merge-drag-grip" title="Drag to reorder">⋮⋮</span>
                <span className="merge-file-index">{idx + 1}</span>
                <div className="merge-file-info">
                  <strong>{file.name}</strong>
                  <span>{formatFileSize(file.size)}</span>
                </div>
                <div className="stage-toolbar">
                  <button
                    type="button"
                    className="page-mini-btn"
                    disabled={idx === 0}
                    onClick={() => moveFile(idx, idx - 1)}
                    title="Move up"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="page-mini-btn"
                    disabled={idx === files.length - 1}
                    onClick={() => moveFile(idx, idx + 1)}
                    title="Move down"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="page-mini-btn danger"
                    onClick={() => removeFile(idx)}
                    title="Remove file"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <aside className="studio-inspector">
        <div className="inspector-section">
          <h3 className="inspector-heading">Merge Queue</h3>
          <div className="inspector-stat-row">
            <span>Files queued</span>
            <strong>{files.length}</strong>
          </div>
          <div className="inspector-stat-row">
            <span>Total size</span>
            <strong>{formatFileSize(totalSize)}</strong>
          </div>
          <button
            type="button"
            className="studio-btn-secondary studio-btn-full"
            onClick={() => addInputRef.current?.click()}
          >
            + Add More PDFs
          </button>
        </div>

        <div className="inspector-footer">
          <button
            type="button"
            className="studio-btn-secondary studio-btn-full"
            disabled={files.length < 2 || processing}
            onClick={() => handleMerge(false, true)}
          >
            Merge & Open in Pages
          </button>
          <button
            type="button"
            className="studio-btn-primary studio-btn-full"
            disabled={files.length < 2 || processing}
            onClick={() => handleMerge(true, false)}
          >
            Merge & Download PDF
          </button>
        </div>
      </aside>
    </div>
  );
}

export default MergeStudio;
