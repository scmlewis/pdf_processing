import React, { useState, useEffect } from 'react';
import axios from 'axios';
import DragDropZone from './DragDropZone';
import FilePreview from './FilePreview';
import ProgressIndicator from './ProgressIndicator';
import ErrorAlert from './ErrorAlert';
import { extractApiError, downloadBlob, createProgressConfig } from '../utils/pdfApi';
import { savePDF } from '../utils/pdfStorage';
import './TabStyles.css';

function MetadataTab({ initialFiles }) {
  const [file, setFile] = useState(null);
  const [metadata, setMetadata] = useState(null);
  const [formValues, setFormValues] = useState({
    title: '',
    author: '',
    subject: '',
    creator: '',
    producer: '',
    keywords: ''
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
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
        setMetadata(null);
        if (window.clearDroppedFiles) {
          window.clearDroppedFiles();
        }
      }
    }
  }, [initialFiles]);

  const handleFilesSelected = (selectedFiles) => {
    if (selectedFiles.length > 0) {
      setFile(selectedFiles[0]);
      setMetadata(null);
      setError(null);
    }
  };

  const handleGetMetadata = async () => {
    if (!file) {
      setError('Please select a PDF file');
      return;
    }

    setLoading(true);
    setError(null);
    setMetadata(null);
    setProgress(0);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await axios.post('/api/pdf/metadata', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        ...createProgressConfig(setProgress)
      });

      setProgress(100);
      const md = response.data.metadata;
      setMetadata(md);
      setFormValues({
        title: md.title || '',
        author: md.author || '',
        subject: md.subject || '',
        creator: md.creator || '',
        producer: md.producer || '',
        keywords: md.keywords || ''
      });
      window.showToast?.('Metadata loaded successfully!', 'success');
    } catch (err) {
      const errMsg = await extractApiError(err, 'Error retrieving metadata');
      window.showToast?.(errMsg, 'error');
      setError(errMsg);
    } finally {
      setLoading(false);
      setProgress(0);
    }
  };

  const handleSaveMetadata = async () => {
    if (!file) return;

    setSaving(true);
    setError(null);
    setProgress(0);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('originalFilename', file.name);
    formData.append('title', formValues.title);
    formData.append('author', formValues.author);
    formData.append('subject', formValues.subject);
    formData.append('creator', formValues.creator);
    formData.append('producer', formValues.producer);
    formData.append('keywords', formValues.keywords);

    try {
      const response = await axios.post('/api/pdf/update-metadata', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        responseType: 'blob',
        ...createProgressConfig(setProgress)
      });

      setProgress(100);
      const baseName = file.name.replace(/\.pdf$/i, '');
      const filename = `${baseName}-metadata-updated.pdf`;
      downloadBlob(response.data, filename);

      await savePDF(filename, response.data, 'metadata');
      if (window.addRecentFile) {
        window.addRecentFile(filename, 'metadata', response.data.size);
      }

      window.showToast?.('Metadata updated and PDF downloaded!', 'success');
    } catch (err) {
      const errMsg = await extractApiError(err, 'Error updating metadata');
      window.showToast?.(errMsg, 'error');
      setError(errMsg);
    } finally {
      setSaving(false);
      setProgress(0);
    }
  };

  const handleFieldChange = (field, value) => {
    setFormValues(prev => ({ ...prev, [field]: value }));
  };

  return (
    <div className="tab-content">
      <h2>PDF Metadata</h2>
      <p>View and edit document properties of your PDF</p>

      <ProgressIndicator
        isLoading={loading || saving}
        progress={progress}
        message={saving ? 'Saving updated metadata...' : 'Reading PDF metadata...'}
      />
      <ErrorAlert error={error} onDismiss={() => setError(null)} />

      <DragDropZone onFilesSelected={handleFilesSelected} multiple={false} label="Drag & drop a PDF to view or edit metadata" />
      {file && <FilePreview files={[file]} onRemoveFile={() => { setFile(null); setMetadata(null); }} />}

      {!loading && !saving && (
        <button onClick={handleGetMetadata} className="action-button" disabled={!file} style={{ marginTop: '20px' }}>
          {metadata ? 'Reload Metadata' : 'Load Metadata'}
        </button>
      )}

      {metadata && (
        <div className="metadata-display" style={{ marginTop: '20px' }}>
          <h3>Edit PDF Properties ({metadata.pageCount} {metadata.pageCount === 1 ? 'page' : 'pages'})</h3>

          <div className="input-group">
            <label>Title</label>
            <input
              type="text"
              value={formValues.title}
              onChange={(e) => handleFieldChange('title', e.target.value)}
              placeholder="Document title"
              className="text-input"
            />
          </div>

          <div className="input-group">
            <label>Author</label>
            <input
              type="text"
              value={formValues.author}
              onChange={(e) => handleFieldChange('author', e.target.value)}
              placeholder="Author name"
              className="text-input"
            />
          </div>

          <div className="input-group">
            <label>Subject</label>
            <input
              type="text"
              value={formValues.subject}
              onChange={(e) => handleFieldChange('subject', e.target.value)}
              placeholder="Document subject"
              className="text-input"
            />
          </div>

          <div className="input-group">
            <label>Keywords (comma-separated)</label>
            <input
              type="text"
              value={formValues.keywords}
              onChange={(e) => handleFieldChange('keywords', e.target.value)}
              placeholder="invoice, finance, 2026"
              className="text-input"
            />
          </div>

          <div className="input-group">
            <label>Creator</label>
            <input
              type="text"
              value={formValues.creator}
              onChange={(e) => handleFieldChange('creator', e.target.value)}
              placeholder="Creator application"
              className="text-input"
            />
          </div>

          <div className="input-group">
            <label>Producer</label>
            <input
              type="text"
              value={formValues.producer}
              onChange={(e) => handleFieldChange('producer', e.target.value)}
              placeholder="PDF producer"
              className="text-input"
            />
          </div>

          {!saving && (
            <button onClick={handleSaveMetadata} className="action-button" style={{ marginTop: '12px' }}>
              Save Updated Metadata
            </button>
          )}

          {metadata.pages && metadata.pages.length > 0 && (
            <div className="pages-info" style={{ marginTop: '24px' }}>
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
                  {metadata.pages.slice(0, 10).map((page, idx) => (
                    <tr key={idx}>
                      <td>{page.index + 1}</td>
                      <td>{page.width.toFixed(0)} pt</td>
                      <td>{page.height.toFixed(0)} pt</td>
                    </tr>
                  ))}
                  {metadata.pages.length > 10 && (
                    <tr>
                      <td colSpan="3">... and {metadata.pages.length - 10} more pages</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default MetadataTab;
