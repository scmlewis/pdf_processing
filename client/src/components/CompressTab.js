import React, { useState, useEffect } from 'react';
import axios from 'axios';
import DragDropZone from './DragDropZone';
import FilePreview from './FilePreview';
import ProgressIndicator from './ProgressIndicator';
import ErrorAlert from './ErrorAlert';
import { extractApiError, downloadBlob, createProgressConfig, getAppSettings } from '../utils/pdfApi';
import { formatFileSize } from '../utils/fileValidation';
import { savePDF } from '../utils/pdfStorage';
import './TabStyles.css';

function CompressTab({ initialFiles }) {
  const [file, setFile] = useState(null);
  const [quality, setQuality] = useState(() => getAppSettings().defaultCompression || 'medium');
  const [stripMetadata, setStripMetadata] = useState(false);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  // Handle initial files passed from global drag-drop
  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      const pdfFile = initialFiles.find(f =>
        f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      if (pdfFile) {
        setFile(pdfFile);
        setStats(null);
        if (window.clearDroppedFiles) {
          window.clearDroppedFiles();
        }
      }
    }
  }, [initialFiles]);

  const handleFilesSelected = (selectedFiles) => {
    if (selectedFiles.length > 0) {
      setFile(selectedFiles[0]);
      setStats(null);
      setError(null);
    }
  };

  const handleCompress = async () => {
    if (!file) {
      setError('Please select a PDF file');
      return;
    }

    setLoading(true);
    setError(null);
    setStats(null);
    setProgress(0);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('originalFilename', file.name);
    formData.append('quality', quality);
    formData.append('stripMetadata', String(stripMetadata));

    try {
      const response = await axios.post('/api/pdf/compress', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        responseType: 'blob',
        ...createProgressConfig(setProgress)
      });

      setProgress(100);
      const baseName = file.name.replace(/\.pdf$/i, '');
      const filename = `${baseName}-compressed.pdf`;
      const compressedSize = response.data.size;
      const savedBytes = file.size - compressedSize;
      const savedPercent = file.size > 0 ? ((savedBytes / file.size) * 100).toFixed(1) : '0.0';

      setStats({
        originalSize: file.size,
        compressedSize,
        savedBytes,
        savedPercent
      });

      downloadBlob(response.data, filename);
      await savePDF(filename, response.data, 'compress');

      if (window.addRecentFile) {
        window.addRecentFile(filename, 'compress', compressedSize);
      }

      window.showToast?.('PDF compressed successfully!', 'success');
    } catch (err) {
      const errMsg = await extractApiError(err, 'Error compressing PDF');
      window.showToast?.(errMsg, 'error');
      setError(errMsg);
    } finally {
      setLoading(false);
      setProgress(0);
    }
  };

  return (
    <div className="tab-content">
      <h2>Compress PDF</h2>
      <p>Optimize object streams and strip unnecessary metadata to reduce PDF size</p>

      <ProgressIndicator isLoading={loading} progress={progress} message="Compressing PDF..." />
      <ErrorAlert error={error} onDismiss={() => setError(null)} />

      <DragDropZone onFilesSelected={handleFilesSelected} multiple={false} label="Drag & drop a PDF to compress" />
      {file && <FilePreview files={[file]} onRemoveFile={() => { setFile(null); setStats(null); }} />}

      {file && (
        <>
          <div className="input-group" style={{ marginTop: '20px' }}>
            <label>Compression Level</label>
            <select
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
              className="text-input"
              disabled={loading}
            >
              <option value="high">High Quality (Object stream optimization)</option>
              <option value="medium">Medium (Balanced optimization)</option>
              <option value="low">Maximum Compression (Also strips metadata)</option>
            </select>
          </div>

          <div className="toggle-section" style={{ marginTop: '10px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={stripMetadata || quality === 'low'}
                disabled={quality === 'low' || loading}
                onChange={(e) => setStripMetadata(e.target.checked)}
              />
              Strip document metadata (title, author, keywords)
            </label>
          </div>
        </>
      )}

      {stats && (
        <div className="metadata-display" style={{ marginTop: '16px' }}>
          <p>
            <strong>Original:</strong> {formatFileSize(stats.originalSize)} →{' '}
            <strong>Compressed:</strong> {formatFileSize(stats.compressedSize)}{' '}
            ({stats.savedBytes > 0 ? `saved ${stats.savedPercent}%` : 'already optimized'})
          </p>
        </div>
      )}

      {!loading && (
        <button onClick={handleCompress} className="action-button" disabled={!file} style={{ marginTop: '20px' }}>
          Compress PDF
        </button>
      )}
    </div>
  );
}

export default CompressTab;
