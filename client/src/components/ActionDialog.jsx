import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';

const backdropVariants = { hidden: { opacity: 0 }, visible: { opacity: 1 } };
const panelVariants = {
  hidden: { opacity: 0, scale: 0.95, y: 12 },
  visible: { opacity: 1, scale: 1, y: 0, transition: { type: 'spring', damping: 25, stiffness: 300 } },
  exit: { opacity: 0, scale: 0.95, y: 12, transition: { duration: 0.15 } },
};

export default function ActionDialog({
  open, title, message, input = false, initialValue = '', placeholder = '',
  confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, loading = false,
  onConfirm, onClose,
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setValue(initialValue);
    const handleKey = (e) => {
      if (e.key === 'Escape' && !loading) onClose();
      if (e.key === 'Enter' && input && !loading) {
        e.preventDefault();
        const trimmed = (inputRef.current?.value || '').trim();
        if (trimmed) onConfirm(trimmed);
      }
    };
    document.addEventListener('keydown', handleKey);
    const focusTimer = setTimeout(() => {
      if (input && inputRef.current) { inputRef.current.focus(); inputRef.current.select(); }
    }, 50);
    return () => { document.removeEventListener('keydown', handleKey); clearTimeout(focusTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialValue, input, loading]);

  const submit = () => {
    if (loading) return;
    if (input) {
      const trimmed = value.trim();
      if (!trimmed) return;
      onConfirm(trimmed);
    } else {
      onConfirm();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          variants={backdropVariants} initial="hidden" animate="visible" exit="hidden"
          style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
          onClick={(e) => { e.stopPropagation(); if (!loading) onClose(); }}
        >
          <motion.div
            className="bg-white dark:bg-surface-card rounded-xl shadow-2xl w-full max-w-md p-5"
            variants={panelVariants} initial="hidden" animate="visible" exit="exit"
            onClick={(e) => e.stopPropagation()}
            role="dialog" aria-modal="true" aria-label={title}
          >
            <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{title}</h3>
            {message && <p className="text-sm text-gray-600 dark:text-gray-300 mt-2">{message}</p>}
            {input && (
              <input
                ref={inputRef}
                type="text"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={placeholder}
                className="mt-4 w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none text-sm"
              />
            )}
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 text-sm disabled:opacity-60"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={loading || (input && !value.trim())}
                className={`px-4 py-2 rounded-lg text-sm font-medium text-white flex items-center gap-2 disabled:opacity-60 ${
                  danger ? 'bg-red-600 hover:bg-red-700' : 'bg-brand-600 hover:bg-brand-700'
                }`}
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
