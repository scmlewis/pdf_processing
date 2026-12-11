import React, { useEffect, useRef } from 'react';
import './App.css';
import { WorkspaceProvider, useWorkspace, STUDIO_MODES } from './context/WorkspaceContext';
import StudioLanding from './components/studio/StudioLanding';
import StudioShell from './components/studio/StudioShell';
import CommandPalette from './components/studio/CommandPalette';
import Toast from './components/Toast';

function StudioAppContent() {
  const {
    activeMode,
    setActiveMode,
    openFiles,
    undo,
    redo,
    canUndo,
    canRedo,
    toast,
    commandOpen,
    setCommandOpen
  } = useWorkspace();

  const globalFileInputRef = useRef(null);

  const handleTriggerOpenFile = () => {
    globalFileInputRef.current?.click();
  };

  const handleGlobalFileChange = (e) => {
    if (e.target.files?.length > 0) {
      openFiles(e.target.files, activeMode);
    }
    e.target.value = '';
  };

  // Global keyboard shortcuts: Ctrl/Cmd+K, Ctrl/Cmd+Z, Ctrl/Cmd+Y, 1-6 mode switching
  useEffect(() => {
    const onKeyDown = (e) => {
      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(!commandOpen);
        return;
      }

      if (commandOpen) return;

      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey && canUndo) {
        e.preventDefault();
        undo();
        return;
      }

      if ((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z')) {
        if (canRedo) {
          e.preventDefault();
          redo();
          return;
        }
      }

      if (
        e.target.tagName === 'INPUT' ||
        e.target.tagName === 'TEXTAREA' ||
        e.target.tagName === 'SELECT' ||
        mod ||
        e.altKey
      ) {
        return;
      }

      const matched = STUDIO_MODES.find(m => m.shortcut === e.key);
      if (matched) {
        setActiveMode(matched.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen, setCommandOpen, canUndo, canRedo, undo, redo, setActiveMode]);

  return (
    <div className="app">
      <input
        ref={globalFileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        onChange={handleGlobalFileChange}
        style={{ display: 'none' }}
      />

      {toast && <Toast message={toast.message} type={toast.type} />}

      <CommandPalette onTriggerOpenFile={handleTriggerOpenFile} />

      {activeMode === null ? (
        <StudioLanding />
      ) : (
        <StudioShell onTriggerOpenFile={handleTriggerOpenFile} />
      )}
    </div>
  );
}

function App() {
  return (
    <WorkspaceProvider>
      <StudioAppContent />
    </WorkspaceProvider>
  );
}

export default App;
