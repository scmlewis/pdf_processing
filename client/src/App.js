import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import './App.css';
import UserGuide from './components/UserGuide';
import SettingsPanel from './components/SettingsPanel';
import Toast from './components/Toast';
import RecentFiles from './components/RecentFiles';
import HomePage from './components/HomePage';
import ToolHeader from './components/ToolHeader';
import ToolPickerModal from './components/ToolPickerModal';
import { getAppSettings } from './utils/pdfApi';
import {
  CombineIcon,
  ExtractIcon,
  ReorderIcon,
  RotateIcon,
  WatermarkIcon,
  CompressIcon,
  MetadataIcon,
  SplitIcon,
  DeleteIcon,
  PageNumbersIcon,
  ConvertIcon as ConvertIconSVG
} from './components/Icons';

// Code-split tool tabs so initial load only fetches the home page
const CombineTab = lazy(() => import('./components/CombineTab'));
const ExtractTab = lazy(() => import('./components/ExtractTab'));
const ReorderTab = lazy(() => import('./components/ReorderTab'));
const RotateTab = lazy(() => import('./components/RotateTab'));
const WatermarkTab = lazy(() => import('./components/WatermarkTab'));
const CompressTab = lazy(() => import('./components/CompressTab'));
const MetadataTab = lazy(() => import('./components/MetadataTab'));
const SplitTab = lazy(() => import('./components/SplitTab'));
const DeleteTab = lazy(() => import('./components/DeleteTab'));
const AddPageNumbersTab = lazy(() => import('./components/AddPageNumbersTab'));
const ConvertTab = lazy(() => import('./components/ConvertTab'));

const TABS = [
  { id: 'combine', label: 'Combine', Icon: CombineIcon, title: 'Combine PDF', component: CombineTab, shortcut: '1' },
  { id: 'extract', label: 'Extract', Icon: ExtractIcon, title: 'Extract Pages', component: ExtractTab, shortcut: '2' },
  { id: 'reorder', label: 'Reorder', Icon: ReorderIcon, title: 'Reorder Pages', component: ReorderTab, shortcut: '3' },
  { id: 'rotate', label: 'Rotate', Icon: RotateIcon, title: 'Rotate Pages', component: RotateTab, shortcut: '4' },
  { id: 'watermark', label: 'Watermark', Icon: WatermarkIcon, title: 'Add Watermark', component: WatermarkTab, shortcut: '5' },
  { id: 'compress', label: 'Compress', Icon: CompressIcon, title: 'Compress PDF', component: CompressTab, shortcut: '6' },
  { id: 'metadata', label: 'Metadata', Icon: MetadataIcon, title: 'Edit Metadata', component: MetadataTab, shortcut: '7' },
  { id: 'split', label: 'Split', Icon: SplitIcon, title: 'Split PDF', component: SplitTab, shortcut: '8' },
  { id: 'delete', label: 'Delete', Icon: DeleteIcon, title: 'Delete Pages', component: DeleteTab, shortcut: '9' },
  { id: 'addpagenumbers', label: 'Page Numbers', Icon: PageNumbersIcon, title: 'Add Page Numbers', component: AddPageNumbersTab, shortcut: '0' },
  { id: 'convert', label: 'Convert', Icon: ConvertIconSVG, title: 'Convert PDF', component: ConvertTab, shortcut: 'c' }
];

function App() {
  const [activeTab, setActiveTab] = useState(null); // null = show home page
  const [toast, setToast] = useState(null);
  const [, setFileCounts] = useState({});
  const [droppedFiles, setDroppedFiles] = useState(null);
  const [showToolPicker, setShowToolPicker] = useState(false);
  const [pendingFiles, setPendingFiles] = useState(null);

  // Apply theme based on saved settings & system preference
  useEffect(() => {
    const applyTheme = () => {
      const settings = getAppSettings();
      if (settings.darkModeAuto && window.matchMedia) {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
      } else {
        document.documentElement.setAttribute('data-theme', 'dark');
      }
    };

    applyTheme();
    window.addEventListener('pdfSettingsChanged', applyTheme);
    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    mediaQuery?.addEventListener?.('change', applyTheme);

    return () => {
      window.removeEventListener('pdfSettingsChanged', applyTheme);
      mediaQuery?.removeEventListener?.('change', applyTheme);
    };
  }, []);

  const handleSelectTool = useCallback((toolId) => {
    setActiveTab(toolId);
  }, []);

  const handleBackToHome = useCallback(() => {
    setActiveTab(null);
    setDroppedFiles(null);
  }, []);

  const handleFilesDropped = useCallback((files) => {
    if (files.length > 0) {
      setPendingFiles(files);
      setShowToolPicker(true);
    }
  }, []);

  const handleToolFromPicker = useCallback((toolId, files) => {
    setDroppedFiles(files);
    setActiveTab(toolId);
    setShowToolPicker(false);
    setPendingFiles(null);
  }, []);

  const handleCloseToolPicker = useCallback(() => {
    setShowToolPicker(false);
    setPendingFiles(null);
  }, []);

  // Keyboard shortcuts handler
  useEffect(() => {
    const handleKeyPress = (e) => {
      if (
        e.target.tagName === 'INPUT' ||
        e.target.tagName === 'TEXTAREA' ||
        e.target.tagName === 'SELECT' ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }

      if (e.key === 'Escape' && showToolPicker) {
        handleCloseToolPicker();
        return;
      }

      if (e.key === 'Escape' && activeTab) {
        handleBackToHome();
        return;
      }

      const keyLower = e.key.toLowerCase();
      const matchedTab = TABS.find(t => t.shortcut === keyLower);
      if (matchedTab) {
        setActiveTab(matchedTab.id);
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        document.querySelector('.help-button')?.click();
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [activeTab, showToolPicker, handleBackToHome, handleCloseToolPicker]);

  const showToast = useCallback((message, type = 'success') => {
    const settings = getAppSettings();
    if (!settings.notificationsEnabled && type !== 'error') {
      return;
    }
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  // Expose toast and file count tracker to window for child components
  useEffect(() => {
    window.showToast = showToast;
    window.updateFileCount = (tabId, count) => {
      setFileCounts(prev => ({ ...prev, [tabId]: count }));
    };
    window.getDroppedFiles = () => droppedFiles;
    window.clearDroppedFiles = () => setDroppedFiles(null);
  }, [droppedFiles, showToast]);

  const activeTabData = useMemo(() => TABS.find(t => t.id === activeTab), [activeTab]);
  const ActiveComponent = activeTabData?.component;
  const ActiveIcon = activeTabData?.Icon;

  if (!activeTab) {
    return (
      <div className="app">
        <UserGuide />
        <SettingsPanel />
        {toast && <Toast message={toast.message} type={toast.type} />}
        {showToolPicker && pendingFiles && (
          <ToolPickerModal
            files={pendingFiles}
            onSelectTool={handleToolFromPicker}
            onClose={handleCloseToolPicker}
          />
        )}
        <HomePage
          onSelectTool={handleSelectTool}
          onFilesDropped={handleFilesDropped}
        />
      </div>
    );
  }

  return (
    <div className="app">
      <UserGuide />
      <SettingsPanel />
      <RecentFiles />
      {toast && <Toast message={toast.message} type={toast.type} />}

      <ToolHeader
        title={activeTabData?.title || ''}
        icon={ActiveIcon ? <ActiveIcon className="w-5 h-5" /> : ''}
        onBack={handleBackToHome}
      />

      <div className="container tool-container">
        <div className="content">
          <Suspense fallback={<div style={{ textAlign: 'center', padding: '40px' }}>Loading tool...</div>}>
            {ActiveComponent && <ActiveComponent onToast={showToast} initialFiles={droppedFiles} />}
          </Suspense>
        </div>
      </div>
    </div>
  );
}

export default App;
