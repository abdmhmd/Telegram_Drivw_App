import { API_BASE_URL } from '../api';
import { getToken } from './secureStore';

/**
 * Upload a local file (from expo-image-picker / expo-document-picker) via XHR so
 * we get progress events. React Native's fetch has no upload progress support.
 *
 * @param {object}   file
 * @param {string}   file.uri    Local file URI (file://... or content://...)
 * @param {string}   file.name   File name to send
 * @param {string}  [file.type]  MIME type (defaults to application/octet-stream)
 * @param {number}  [file.size]  Size in bytes (informational; also passed to onProgress)
 * @param {string|number|null} [parentId]
 * @param {(progress: {loaded:number,total:number,percent:number,file:object}) => void} [onProgress]
 * @param {object}  [options]
 * @param {AbortSignal} [options.signal] AbortController-like cancellation
 *
 * @returns {{ promise: Promise<object>, abort: () => void }}
 */
export function uploadFile(file, parentId = null, onProgress, options = {}) {
  const { uri, name, type = 'application/octet-stream', size } = file || {};
  const { signal } = options;

  const xhr = new XMLHttpRequest();
  let settled = false;

  const promise = new Promise(async (resolve, reject) => {
    if (!uri || !name) {
      reject(new Error('uploadFile: file.uri and file.name are required'));
      return;
    }

    const finishReject = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    const finishResolve = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    try {
      const token = await getToken();

      xhr.open('POST', `${API_BASE_URL}/files/upload`);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      if (xhr.upload) {
        xhr.upload.onprogress = (event) => {
          if (!onProgress) return;
          const total = event.total || size || 0;
          const loaded = event.loaded || 0;
          onProgress({
            loaded,
            total,
            percent: total ? Math.round((loaded / total) * 100) : 0,
            file,
          });
        };
      }

      xhr.onload = () => {
        let data;
        try {
          data = xhr.responseText ? JSON.parse(xhr.responseText) : {};
        } catch {
          data = { error: xhr.responseText };
        }

        if (xhr.status >= 200 && xhr.status < 300) {
          finishResolve(data);
        } else {
          const err = new Error(data?.error || `Upload failed (${xhr.status})`);
          err.status = xhr.status;
          err.data = data;
          finishReject(err);
        }
      };

      xhr.onerror = () => finishReject(new Error('Network error during upload'));
      xhr.onabort = () => {
        const err = new Error('Upload cancelled');
        err.name = 'AbortError';
        finishReject(err);
      };
      xhr.ontimeout = () => finishReject(new Error('Upload timed out'));

      const formData = new FormData();
      formData.append('file', { uri, name, type });
      if (parentId !== null && parentId !== undefined) {
        formData.append('parent_id', parentId);
      }

      // Wire AbortController-like cancellation.
      if (signal) {
        if (signal.aborted) {
          xhr.abort();
          return;
        }
        signal.addEventListener('abort', () => xhr.abort(), { once: true });
      }

      xhr.send(formData);
    } catch (err) {
      finishReject(err);
    }
  });

  return {
    promise,
    abort: () => xhr.abort(),
  };
}

export default uploadFile;
