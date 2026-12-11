import React, { useState, useCallback, useRef } from 'react';
import './HomePage.css';
import {
  CombineIcon,
  SplitIcon,
  ReorderIcon,
  DeleteIcon,
  RotateIcon,
  CompressIcon,
  ExtractIcon,
  WatermarkIcon,
  PageNumbersIcon,
  MetadataIcon,
  ConvertIcon,
  PDFIcon
} from './Icons';

const TOOL_CATEGORIES = [
  {
    name: 'Organize',
    tools: [
      {
        id: 'combine',
        Icon: CombineIcon,
        title: 'Combine PDF',
        description: 'Merge multiple files or pick specific pages from two documents.',
        shortcut: '1'
      },
      {
        id: 'split',
        Icon: SplitIcon,
        title: 'Split PDF',
        description: 'Break a document into single pages, chunks, or custom ranges.',
        shortcut: '8'
      },
      {
        id: 'reorder',
        Icon: ReorderIcon,
        title: 'Reorder Pages',
        description: 'Drag thumbnails or enter an order to rearrange pages.',
        shortcut: '3'
      },
      {
        id: 'delete',
        Icon: DeleteIcon,
        title: 'Delete Pages',
        description: 'Remove unwanted pages with visual thumbnail selection.',
        shortcut: '9'
      }
    ]
  },
  {
    name: 'Transform',
    tools: [
      {
        id: 'extract',
        Icon: ExtractIcon,
        title: 'Extract Pages',
        description: 'Pull selected pages or ranges into a new PDF file.',
        shortcut: '2'
      },
      {
        id: 'rotate',
        Icon: RotateIcon,
        title: 'Rotate Pages',
        description: 'Rotate individual pages or entire documents by 90, 180, or 270 degrees.',
        shortcut: '4'
      },
      {
        id: 'compress',
        Icon: CompressIcon,
        title: 'Compress PDF',
        description: 'Optimize object streams and strip metadata to trim file size.',
        shortcut: '6'
      }
    ]
  },
  {
    name: 'Enhance',
    tools: [
      {
        id: 'watermark',
        Icon: WatermarkIcon,
        title: 'Add Watermark',
        description: 'Stamp custom rotated text across every page with opacity controls.',
        shortcut: '5'
      },
      {
        id: 'addpagenumbers',
        Icon: PageNumbersIcon,
        title: 'Page Numbers',
        description: 'Number pages with custom placement, format, and margins.',
        shortcut: '0'
      },
      {
        id: 'metadata',
        Icon: MetadataIcon,
        title: 'Edit Metadata',
        description: 'Inspect and update document title, author, subject, and keywords.',
        shortcut: '7'
      }
    ]
  },
  {
    name: 'Convert',
    tools: [
      {
        id: 'convert',
        Icon: ConvertIcon,
        title: 'PDF to Text or Markdown',
        description: 'Extract clean plain text or structured Markdown with HTML preview.',
        shortcut: 'C'
      }
    ]
  }
];

const HomePage = ({ onSelectTool, onFilesDropped }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [, setDragCounter] = useState(0);
  const fileInputRef = useRef(null);

  const handleDragEnter = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragCounter(prev => prev + 1);
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true);
    }
  }, []);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragCounter(prev => {
      const newCount = prev - 1;
      if (newCount === 0) {
        setIsDragging(false);
      }
      return newCount;
    });
  }, []);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    setDragCounter(0);

    const files = Array.from(e.dataTransfer.files).filter(
      file => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    );

    if (files.length > 0 && onFilesDropped) {
      onFilesDropped(files);
    }
  }, [onFilesDropped]);

  const handleQuickUpload = (e) => {
    const files = Array.from(e.target.files || []).filter(
      file => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    );
    if (files.length > 0 && onFilesDropped) {
      onFilesDropped(files);
    }
    e.target.value = '';
  };

  return (
    <div
      className={`home-page ${isDragging ? 'dragging' : ''}`}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        onChange={handleQuickUpload}
        style={{ display: 'none' }}
      />

      {/* Global Drop Overlay */}
      {isDragging && (
        <div className="global-drop-overlay">
          <div className="drop-overlay-content">
            <div className="drop-icon">
              <PDFIcon />
            </div>
            <h2 className="drop-title">Drop your PDF files</h2>
            <p className="drop-subtitle">Release to pick a tool for your document</p>
          </div>
        </div>
      )}

      <div className="home-shell">
        <header className="home-hero">
          <div className="hero-copy">
            <span className="hero-eyebrow">PDF Workspace</span>
            <h1 className="hero-title">Process PDFs without the friction.</h1>
            <p className="hero-subtitle">
              Merge, split, reorder, compress, watermark, and convert documents in seconds. Processed in memory with no files stored on disk.
            </p>
            <div className="hero-actions">
              <button
                type="button"
                className="hero-primary-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                Open PDF
              </button>
              <button
                type="button"
                className="hero-secondary-btn"
                onClick={() => onSelectTool('combine')}
              >
                Merge Files
              </button>
            </div>
          </div>

          <button
            type="button"
            className="hero-drop-card"
            onClick={() => fileInputRef.current?.click()}
          >
            <div className="hero-drop-icon">
              <PDFIcon />
            </div>
            <div className="hero-drop-text">
              <strong>Drop a PDF anywhere</strong>
              <span>or click to browse up to 50 files (50 MB each)</span>
            </div>
            <div className="hero-drop-meta">
              <span>Press <kbd>1</kbd> to <kbd>0</kbd> or <kbd>C</kbd> for quick tools</span>
            </div>
          </button>
        </header>

        <main className="tools-container">
          {TOOL_CATEGORIES.map((category) => (
            <section key={category.name} className="tool-category">
              <div className="category-header">
                <h2 className="category-title">{category.name}</h2>
                <span className="category-count">{category.tools.length}</span>
              </div>
              <div className="tools-grid">
                {category.tools.map((tool) => {
                  const IconComponent = tool.Icon;
                  return (
                    <button
                      type="button"
                      key={tool.id}
                      className="tool-card"
                      onClick={() => onSelectTool(tool.id)}
                    >
                      <div className="tool-card-top">
                        <div className="tool-icon-wrapper">
                          <IconComponent className="tool-icon" />
                        </div>
                        <kbd className="tool-shortcut" title={`Shortcut: ${tool.shortcut}`}>
                          {tool.shortcut}
                        </kbd>
                      </div>
                      <div className="tool-content">
                        <h3 className="tool-title">{tool.title}</h3>
                        <p className="tool-description">{tool.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </main>
      </div>
    </div>
  );
};

export default HomePage;
