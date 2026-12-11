import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useWorkspace } from '../../context/WorkspaceContext';
import { extractApiError, downloadBlob, createProgressConfig } from '../../utils/pdfApi';
import ProgressIndicator from '../ProgressIndicator';
import ErrorAlert from '../ErrorAlert';

function safeMarkdownToHtml(md) {
  if (!md) return '';
  const escaped = md
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  return escaped
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/^---$/gm, '<hr>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>')
    .replace(/^/, '<p>')
    .replace(/$/, '</p>');
}

function ConvertStudio({ onTriggerOpenFile }) {
  const { activeFile, showToast } = useWorkspace();
  const [format, setFormat] = useState('markdown'); // 'markdown' | 'text'
  const [viewMode, setViewMode] = useState('raw');  // 'raw' | 'preview'
  const [result, setResult] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  useEffect(() => {
    setResult(null);
    setError(null);
  }, [activeFile, format]);

  const handleConvert = async () => {
    if (!activeFile) return;
    setProcessing(true);
    setError(null);
    setProgress(0);

    const formData = new FormData();
    formData.append('file', activeFile);
    formData.append('originalFilename', activeFile.name);
    const endpoint = format === 'markdown' ? '/api/pdf/convert-markdown' : '/api/pdf/convert-text';

    try {
      const response = await axios.post(endpoint, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        ...createProgressConfig(setProgress)
      });

      setProgress(100);
      const content = format === 'markdown' ? response.data.markdown : response.data.text;
      setResult({
        content,
        pageCount: response.data.pageCount
      });
      showToast(`Converted to ${format === 'markdown' ? 'Markdown' : 'Plain Text'}`, 'success');
    } catch (err) {
      const msg = await extractApiError(err, 'Failed to convert PDF');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setProcessing(false);
      setProgress(0);
    }
  };

  const handleCopy = async () => {
    if (!result?.content) return;
    try {
      await navigator.clipboard.writeText(result.content);
      showToast('Copied to clipboard', 'success');
    } catch {
      showToast('Could not copy to clipboard', 'error');
    }
  };

  const handleDownload = () => {
    if (!result?.content || !activeFile) return;
    const ext = format === 'markdown' ? 'md' : 'txt';
    const mime = format === 'markdown' ? 'text/markdown' : 'text/plain';
    const base = activeFile.name.replace(/\.pdf$/i, '');
    const blob = new Blob([result.content], { type: `${mime};charset=utf-8` });
    downloadBlob(blob, `${base}.${ext}`);
  };

  const wordCount = result?.content
    ? result.content.trim().split(/\s+/).filter(Boolean).length
    : 0;

  if (!activeFile) {
    return (
      <div className="studio-split">
        <div className="studio-stage">
          <div className="stage-empty-card">
            <h3>No PDF loaded yet</h3>
            <p>Open a PDF to extract structured Markdown or clean plain text with instant preview and export.</p>
            <button type="button" className="studio-btn-primary" onClick={onTriggerOpenFile}>
              Open PDF
            </button>
          </div>
        </div>
        <aside className="studio-inspector">
          <div className="inspector-section">
            <h3 className="inspector-heading">Convert</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Turn PDFs into Markdown (.md) or Plain Text (.txt) with headings, lists, and table formatting.
            </p>
          </div>
        </aside>
      </div>
    );
  }

  return (
    <div className="studio-split">
      <ProgressIndicator isLoading={processing} progress={progress} message="Extracting text..." />

      <div className="studio-stage">
        <div className="stage-header">
          <div className="stage-title-group">
            <h2>Convert PDF</h2>
            <p>Extract Markdown or plain text directly from your active document.</p>
          </div>
          {result && format === 'markdown' && (
            <div className="stage-toolbar">
              <button
                type="button"
                className={`stage-chip ${viewMode === 'raw' ? 'active' : ''}`}
                onClick={() => setViewMode('raw')}
              >
                Raw Markdown
              </button>
              <button
                type="button"
                className={`stage-chip ${viewMode === 'preview' ? 'active' : ''}`}
                onClick={() => setViewMode('preview')}
              >
                Rendered HTML
              </button>
            </div>
          )}
        </div>

        <ErrorAlert error={error} onDismiss={() => setError(null)} />

        {result ? (
          <div className="convert-output-box">
            {viewMode === 'preview' && format === 'markdown' ? (
              <div
                className="convert-html-preview"
                dangerouslySetInnerHTML={{ __html: safeMarkdownToHtml(result.content) }}
              />
            ) : (
              <textarea
                className="convert-output-textarea"
                value={result.content}
                readOnly
              />
            )}
          </div>
        ) : (
          <div className="stage-empty-card">
            <h3>Ready to convert {activeFile.name}</h3>
            <p>Pick Markdown or Plain Text in the inspector and click Convert.</p>
            <button type="button" className="studio-btn-primary" onClick={handleConvert} disabled={processing}>
              Convert to {format === 'markdown' ? 'Markdown' : 'Text'}
            </button>
          </div>
        )}
      </div>

      <aside className="studio-inspector">
        <div className="inspector-section">
          <h3 className="inspector-heading">Output Format</h3>
          <div className="segmented-control">
            <button
              type="button"
              className={`segmented-btn ${format === 'markdown' ? 'active' : ''}`}
              onClick={() => setFormat('markdown')}
            >
              Markdown (.md)
            </button>
            <button
              type="button"
              className={`segmented-btn ${format === 'text' ? 'active' : ''}`}
              onClick={() => setFormat('text')}
            >
              Plain Text (.txt)
            </button>
          </div>
        </div>

        {result && (
          <div className="inspector-section">
            <h3 className="inspector-heading">Stats</h3>
            <div className="inspector-stat-row">
              <span>Pages</span>
              <strong>{result.pageCount}</strong>
            </div>
            <div className="inspector-stat-row">
              <span>Words</span>
              <strong>{wordCount.toLocaleString()}</strong>
            </div>
            <div className="inspector-stat-row">
              <span>Characters</span>
              <strong>{result.content.length.toLocaleString()}</strong>
            </div>
          </div>
        )}

        <div className="inspector-footer">
          {result ? (
            <>
              <button type="button" className="studio-btn-secondary studio-btn-full" onClick={handleCopy}>
                Copy to Clipboard
              </button>
              <button type="button" className="studio-btn-primary studio-btn-full" onClick={handleDownload}>
                Download .{format === 'markdown' ? 'md' : 'txt'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="studio-btn-primary studio-btn-full"
              disabled={processing}
              onClick={handleConvert}
            >
              Convert to {format === 'markdown' ? 'Markdown' : 'Text'}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}

export default ConvertStudio;
