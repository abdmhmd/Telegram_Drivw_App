import { useEffect } from 'react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import useStore from '../store/useStore';
import { authApi } from '../api';
import { maskPhone } from '../utils/helpers';
import { useNavigate } from 'react-router-dom';
import { Cloud, HardDrive, LogOut, Database, FolderOpen, Moon, Sun, X } from 'lucide-react';

function formatSize(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${units[i]}`;
}

export default function Sidebar() {
  const {
    phone, stats, clearAuth, navigateToFolder, theme, toggleTheme,
    sidebarOpen, setSidebarOpen,
  } = useStore();
  const navigate = useNavigate();

  // UX13: another tab removed the token → reuse the auth:expired flow.
  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key === 'token' && event.oldValue && event.newValue === null) {
        window.dispatchEvent(
          new CustomEvent('auth:expired', {
            detail: { returnUrl: window.location.pathname + window.location.search },
          })
        );
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch (err) {
      console.error('[Sidebar] Logout API call failed:', err.message);
      if (err.response?.status !== 401) {
        toast.error('Logout failed. Please try again.');
        return;
      }
    }
    clearAuth();
    toast.success('Logged out');
    navigate('/login');
  };

  const usagePercent = Math.min((stats.usedSpace / (5 * 1024 * 1024 * 1024)) * 100, 100);

  const handleNav = (folderId) => {
    navigateToFolder(folderId);
    setSidebarOpen(false);
  };

  return (
    <>
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar: slide-out drawer on mobile, fixed rail on desktop */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 transform transition-transform duration-300 ease-in-out md:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <SidebarContent
          phone={phone}
          stats={stats}
          usagePercent={usagePercent}
          handleNav={handleNav}
          toggleTheme={toggleTheme}
          theme={theme}
          handleLogout={handleLogout}
          onClose={() => setSidebarOpen(false)}
        />
      </aside>
    </>
  );
}

function SidebarContent({ phone, stats, usagePercent, handleNav, toggleTheme, theme, handleLogout, onClose }) {
  return (
    <div className="h-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-xl border-r border-gray-200/50 dark:border-gray-700/50 p-4 flex flex-col">
      {/* Header: Logo + phone */}
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 bg-brand-500 rounded-xl flex items-center justify-center flex-shrink-0">
          <Cloud className="w-5 h-5 text-black" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">Telegram Drive</p>
          <p className="text-xs text-gray-400 truncate">{maskPhone(phone)}</p>
        </div>
        <button
          onClick={onClose}
          className="icon-btn md:hidden flex-shrink-0"
          aria-label="Close menu"
        >
          <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1">
        <motion.button
          onClick={() => handleNav('root')}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-brand-50 dark:hover:bg-surface-hover hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
          whileHover={{ x: 4 }}
          whileTap={{ scale: 0.98 }}
        >
          <FolderOpen className="w-5 h-5" />
          <span className="text-sm font-medium">All Files</span>
        </motion.button>
      </nav>

      {/* Storage slider */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
            <HardDrive className="w-3.5 h-3.5" />
            <span>Storage</span>
          </div>
          <span className="text-xs font-medium text-gray-600 dark:text-gray-300">{formatSize(stats.usedSpace)}</span>
        </div>
        <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2 overflow-hidden">
          <motion.div
            className="bg-brand-500 h-2 rounded-full"
            initial={{ width: 0 }}
            animate={{ width: `${usagePercent}%` }}
            transition={{ duration: 1, ease: 'easeOut' }}
          />
        </div>
        <div className="flex items-center gap-3 mt-2 text-[10px] text-gray-400">
          <div className="flex items-center gap-1">
            <Database className="w-3 h-3" />
            <span>{stats.files} {stats.files === 1 ? 'file' : 'files'}</span>
          </div>
          <span className="text-gray-300 dark:text-gray-600">·</span>
          <span>{stats.folders} {stats.folders === 1 ? 'folder' : 'folders'}</span>
        </div>
      </div>

      {/* Footer: Theme + Logout */}
      <div className="flex items-center justify-between pt-3 border-t border-gray-200 dark:border-gray-700">
        <span className="text-xs text-gray-400">{usagePercent.toFixed(0)}% used</span>
        <div className="flex items-center gap-1">
          <motion.button
            onClick={toggleTheme}
            className="p-2 rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </motion.button>
          <motion.button
            onClick={handleLogout}
            className="p-2 rounded-lg text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
            title="Logout"
            aria-label="Log out"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
          >
            <LogOut className="w-4 h-4" />
          </motion.button>
        </div>
      </div>
    </div>
  );
}
