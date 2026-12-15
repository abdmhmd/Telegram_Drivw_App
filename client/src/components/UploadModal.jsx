import { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDropzone } from 'react-dropzone';
import useStore from '../store/useStore';
import { API_BASE_URL } from '../api';
import toast from 'react-hot-toast';
import { Upload, X, File, Loader2, CheckCircle, AlertCircle, AlertTriangle } from 'lucide-react';

const MAX_TG_SIZE = 2 * 1024 * 1024 * 1024; // Telegram standard upload limit: 2GB
const SPEED_WINDOW = 5; // rolling average over the last 5 progress events

const backdropVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
};

const modalVariants = {
  hidden: { opacity: 0, scale: 0.92, y: 20 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { type: 'spring', damping: 25, stiffness: 300 },
  },
  exit: {
    opacity: 0,
    scale: 0.92,
    y: 20,
    transition: { duration: 0.15 },
  },
};

function formatSize(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

function formatSpeed(bytesPerSec) {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '—';
  const units = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
  let i = Math.floor(Math.log(bytesPerSec) / Math.log(1024));
  i = Math.min(Math.max(i, 0), units.length - 1);
  return `${(bytesPerSec / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const s = Math.round(seconds);
  if (s < 60) return `${s}s left`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s left`;
}

// Rolling-average speed: average of the last SPEED_WINDOW instantaneous speeds.
function averageSpeed(samples) {
  if (!samples || samples.length === 0) return 0;
  return samples.reduce((a, b) => a + b, 0) / samples.length;
}

export default function UploadModal() {
  const { setShowUpload, currentFolder, loadItems } = useStore();
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState({});
  const [speeds, setSpeeds] = useState({});
  const [etas, setEtas] = useState({});
  const [completed, setCompleted] = useState([]);
  const [errors, setErrors] = useState([]);

  // Per-file rolling speed state (kept in refs so they don't trigger renders).
  const speedSamplesRef = useRef({});
  const lastSampleRef = useRef({});
  const xhrRef = useRef(null);
  const abortedRef = useRef(false);

  // Abort any in-flight upload if the modal unmounts.
  useEffect(() => () => {
    abortedRef.current = true;
    try { xhrRef.current?.abort(); } catch { /* noop */ }
  }, []);

  const calculateSpeed = useCallback((index, loaded, now) => {
    const last = lastSampleRef.current[index];
    lastSampleRef.current[index] = { loaded, time: now };

    if (!last) return 0;

    const dt = (now - last.time) / 1000; // seconds
    const deltaBytes = loaded - last.loaded;
    if (dt <= 0 || deltaBytes <= 0) {
      return averageSpeed(speedSamplesRef.current[index]);
    }

    const instantaneous = deltaBytes / dt; // bytes/sec
    const samples = speedSamplesRef.current[index] || [];
    samples.push(instantaneous);
    while (samples.length > SPEED_WINDOW) samples.shift();
    speedSamplesRef.current[index] = samples;
    return averageSpeed(samples);
  }, []);

  const onDrop = useCallback((accepted) => {
    const valid = [];
    const tooBig = [];
    accepted.forEach((file) => {
      if (file.size > MAX_TG_SIZE) {
        tooBig.push(file);
      } else {
        valid.push(file);
      }
    });
    if (valid.length) setFiles((prev) => [...prev, ...valid]);
    if (tooBig.length) {
      setErrors((prev) => [
        ...prev,
        ...tooBig.map((f) => ({ name: f.name, error: 'Exceeds the 2GB Telegram limit' })),
      ]);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    noClick: files.length > 0,
  });

  const removeFile = (index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  // Promise-based XMLHttpRequest upload with real progress events.
  const uploadOne = (index, file) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;

      xhr.upload.addEventListener('progress', (e) => {
        if (!e.lengthComputable) return;
        const pct = Math.round((e.loaded / e.total) * 100);
        setProgress((prev) => ({ ...prev, [index]: pct }));

        const avg = calculateSpeed(index, e.loaded, performance.now());
        if (avg > 0) {
          setSpeeds((prev) => ({ ...prev, [index]: avg }));
          const remaining = e.total - e.loaded;
          setEtas((prev) => ({ ...prev, [index]: remaining / avg }));
        }
      });

      xhr.onload = () => {
        xhrRef.current = null;
        if (xhr.status >= 200 && xhr.status < 300) {
          let data = {};
          try { data = xhr.responseText ? JSON.parse(xhr.responseText) : {}; } catch { /* noop */ }
          resolve(data);
        } else {
          let message = `Upload failed (${xhr.status})`;
          try {
            const data = JSON.parse(xhr.responseText);
            if (data?.error) message = data.error;
          } catch { /* noop */ }
          if (xhr.status === 413) message = 'File too large (max 2GB)';
          reject(new Error(message));
        }
      };

      xhr.onerror = () => {
        xhrRef.current = null;
        reject(new Error('Network error during upload'));
      };

      xhr.ontimeout = () => {
        xhrRef.current = null;
        reject(new Error('Upload timed out'));
      };

      xhr.onabort = () => {
        xhrRef.current = null;
        reject(new DOMException('Upload aborted', 'AbortError'));
      };

      xhr.open('POST', `${API_BASE_URL}/files/upload`);
      const token = localStorage.getItem('token');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      const formData = new FormData();
      formData.append('file', file);
      if (currentFolder) formData.append('parent_id', currentFolder);
      xhr.send(formData);
    });

  const handleUpload = async () => {
    if (files.length === 0) return;
    setUploading(true);
    abortedRef.current = false;
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < files.length; i++) {
      if (abortedRef.current) break;
      const file = files[i];
      if (file.size > MAX_TG_SIZE) {
        setErrors((prev) => [...prev, { index: i, name: file.name, error: 'Exceeds the 2GB Telegram limit' }]);
        failCount++;
        continue;
      }

      setProgress((prev) => ({ ...prev, [i]: 0 }));
      speedSamplesRef.current[i] = [];
      lastSampleRef.current[i] = null;

      try {
        await uploadOne(i, file);
        setProgress((prev) => ({ ...prev, [i]: 100 }));
        setCompleted((prev) => [...prev, i]);
        successCount++;
      } catch (err) {
        if (err.name === 'AbortError') break;
        setErrors((prev) => [...prev, { index: i, name: file.name, error: err.message }]);
        failCount++;
      }
    }

    setUploading(false);

    if (abortedRef.current) return;

    // Refresh the current folder in place — no full page reload, same folder,
    // and the existing scroll container is never recreated.
    if (successCount > 0) {
      await loadItems(currentFolder);
      toast.success(
        successCount === 1 ? 'File uploaded successfully' : `${successCount} files uploaded successfully`
      );
    }

    if (failCount > 0) {
      toast.error(
        failCount === 1 ? '1 file failed to upload' : `${failCount} files failed to upload`
      );
    }

    // Close smoothly (no artificial delay). Keep the modal open if there were
    // failures so the user can review the error list.
    if (failCount === 0) {
      setShowUpload(false);
    }
  };

  const handleCancel = () => {
    if (uploading) {
      abortedRef.current = true;
      try { xhrRef.current?.abort(); } catch { /* noop */ }
    }
    setShowUpload(false);
  };

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        variants={backdropVariants}
        initial="hidden"
        animate="visible"
        exit="hidden"
        style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
      >
        <motion.div
          className="bg-white dark:bg-surface-card rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col mx-2 sm:mx-0"
          variants={modalVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between p-4 sm:p-5 border-b border-gray-100 dark:border-surface-border">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Upload Files</h2>
            <button onClick={handleCancel} className="icon-btn" aria-label="Close upload dialog">
              <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5">
            <div
              {...getRootProps()}
              className={`border-2 border-dashed rounded-xl p-6 sm:p-8 text-center cursor-pointer transition-all duration-200 ${
                isDragActive
                  ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20'
                  : 'border-gray-300 dark:border-gray-600 hover:border-brand-400 dark:hover:border-brand-500'
              }`}
            >
              <input {...getInputProps()} />
              <Upload className={`w-8 h-8 sm:w-10 sm:h-10 mx-auto mb-3 ${isDragActive ? 'text-brand-500' : 'text-gray-400 dark:text-gray-500'}`} />
              {isDragActive ? (
                <p className="text-brand-600 dark:text-brand-400 font-medium">Drop files here...</p>
              ) : (
                <>
                  <p className="text-gray-600 dark:text-gray-300 font-medium">Drag & drop files here</p>
                  <p className="text-gray-400 dark:text-gray-500 text-sm mt-1">or click to browse</p>
                  <p className="text-gray-400 dark:text-gray-500 text-xs mt-2">Max 2GB per file (Telegram limit)</p>
                </>
              )}
            </div>

            {files.length > 0 && (
              <div className="mt-4 space-y-2 max-h-[40vh] overflow-y-auto">
                {files.map((file, i) => {
                  const fileTooBig = file.size > MAX_TG_SIZE;
                  const fileError = errors.find((e) => e.index === i);
                  return (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.2 }}
                      className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg"
                    >
                      <File className={`w-6 h-6 sm:w-8 sm:h-8 flex-shrink-0 ${fileTooBig ? 'text-amber-500' : 'text-brand-500'}`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{file.name}</p>
                        <p className="text-xs text-gray-400 dark:text-gray-500">{formatSize(file.size)}</p>

                        {fileTooBig && (
                          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Exceeds 2GB Telegram limit
                          </p>
                        )}

                        {!fileTooBig && progress[i] !== undefined && uploading && !completed.includes(i) && (
                          <>
                            <div className="mt-1 w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5 overflow-hidden">
                              <motion.div
                                className="bg-brand-500 h-1.5 rounded-full"
                                initial={{ width: 0 }}
                                animate={{ width: `${progress[i]}%` }}
                                transition={{ duration: 0.3 }}
                              />
                            </div>
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                              Uploading: {progress[i]}%
                              {speeds[i] ? ` (${formatSpeed(speeds[i])})` : ''}
                              {etas[i] && Number.isFinite(etas[i]) ? ` · ${formatEta(etas[i])}` : ''}
                            </p>
                          </>
                        )}
                      </div>
                      {completed.includes(i) ? (
                        <CheckCircle className="w-5 h-5 text-brand-500 flex-shrink-0" />
                      ) : fileError ? (
                        <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
                      ) : uploading ? (
                        <Loader2 className="w-5 h-5 text-brand-500 animate-spin flex-shrink-0" />
                      ) : (
                        <button onClick={() => removeFile(i)} className="p-1.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded" aria-label={`Remove ${file.name}`}>
                          <X className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                        </button>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            )}

            {errors.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                className="mt-3 p-3 bg-red-50 dark:bg-red-900/30 rounded-lg"
              >
                {errors.map((err, i) => (
                  <p key={i} className="text-xs text-red-600 dark:text-red-400">{err.name}: {err.error}</p>
                ))}
              </motion.div>
            )}
          </div>

          <div className="p-4 sm:p-5 border-t border-gray-100 dark:border-surface-border flex gap-3">
            <button onClick={handleCancel} className="btn-secondary flex-1">
              {uploading ? 'Cancel upload' : 'Cancel'}
            </button>
            <button
              onClick={handleUpload}
              disabled={files.length === 0 || uploading}
              className="btn-primary flex-1"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {uploading ? 'Uploading...' : `Upload ${files.length > 0 ? `(${files.length})` : ''}`}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
