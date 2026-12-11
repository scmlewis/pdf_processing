import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useWorkspace, STUDIO_MODES } from '../../context/WorkspaceContext';
import { downloadBlob } from '../../utils/pdfApi';

function CommandPalette({ onTriggerOpenFile }) {
  const {
    commandOpen,
    setCommandOpen,
    setActiveMode,
    activeFile,
    canUndo,
    canRedo,
    undo,
    redo,
    theme,
    toggleTheme,
    closeWorkspace
  } = useWorkspace();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (commandOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [commandOpen]);

  const items = useMemo(() => {
    const modeItems = STUDIO_MODES.map(m => ({
      id: `mode-${m.id}`,
      group: 'Studio Modes',
      label: m.label,
      detail: m.shortDesc,
      shortcut: m.shortcut,
      searchText: `${m.label} ${m.shortDesc} ${m.keywords.join(' ')}`.toLowerCase(),
      run: () => setActiveMode(m.id)
    }));

    const actionItems = [
      {
        id: 'action-open',
        group: 'Document',
        label: activeFile ? 'Replace active PDF' : 'Open PDF file',
        detail: 'Choose a PDF from your computer',
        shortcut: 'O',
        searchText: 'open upload load replace file pdf',
        run: () => onTriggerOpenFile?.()
      },
      ...(activeFile ? [{
        id: 'action-download',
        group: 'Document',
        label: `Download ${activeFile.name}`,
        detail: 'Save the current workspace PDF to disk',
        shortcut: 'D',
        searchText: 'download save export current pdf',
        run: () => downloadBlob(activeFile, activeFile.name)
      }] : []),
      ...(canUndo ? [{
        id: 'action-undo',
        group: 'History',
        label: 'Undo last edit',
        detail: 'Step back to the previous PDF version',
        shortcut: 'Ctrl Z',
        searchText: 'undo revert back history',
        run: () => undo()
      }] : []),
      ...(canRedo ? [{
        id: 'action-redo',
        group: 'History',
        label: 'Redo edit',
        detail: 'Restore the next PDF version',
        shortcut: 'Ctrl Y',
        searchText: 'redo forward history',
        run: () => redo()
      }] : []),
      {
        id: 'action-theme',
        group: 'Appearance',
        label: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`,
        detail: 'Toggle workspace color theme',
        shortcut: 'T',
        searchText: 'theme dark light mode appearance',
        run: () => toggleTheme()
      },
      ...(activeFile ? [{
        id: 'action-close',
        group: 'Document',
        label: 'Close workspace & return home',
        detail: 'Clear current session and go to landing',
        shortcut: 'Esc',
        searchText: 'close home reset clear exit',
        run: () => closeWorkspace()
      }] : [])
    ];

    const all = [...modeItems, ...actionItems];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(item => item.searchText.includes(q));
  }, [
    query,
    activeFile,
    canUndo,
    canRedo,
    theme,
    setActiveMode,
    onTriggerOpenFile,
    undo,
    redo,
    toggleTheme,
    closeWorkspace
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!commandOpen) return null;

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setCommandOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[selectedIndex]) {
      e.preventDefault();
      items[selectedIndex].run();
      setCommandOpen(false);
    }
  };

  return (
    <div className="cmd-overlay" onClick={() => setCommandOpen(false)}>
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        <div className="cmd-input-row">
          <input
            ref={inputRef}
            type="text"
            className="cmd-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a tool or action (e.g., rotate, watermark, zip, metadata)..."
          />
          <kbd className="cmd-esc">Esc</kbd>
        </div>

        <div className="cmd-list" role="listbox">
          {items.length === 0 ? (
            <div className="cmd-empty">No matching tools or actions</div>
          ) : (
            items.map((item, idx) => (
              <button
                type="button"
                key={item.id}
                role="option"
                aria-selected={idx === selectedIndex}
                className={`cmd-item ${idx === selectedIndex ? 'selected' : ''}`}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => {
                  item.run();
                  setCommandOpen(false);
                }}
              >
                <div className="cmd-item-text">
                  <span className="cmd-item-label">{item.label}</span>
                  <span className="cmd-item-detail">{item.detail}</span>
                </div>
                <kbd className="cmd-item-shortcut">{item.shortcut}</kbd>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default CommandPalette;
