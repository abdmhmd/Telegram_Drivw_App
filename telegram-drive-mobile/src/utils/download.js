import { Directory, File, Paths } from 'expo-file-system';
import { fileUrl, getAuthHeader } from '../api';

const DOWNLOADS_DIR = new Directory(Paths.document, 'downloads');

function safeFileName(name) {
  const base = String(name || '').trim() || 'file';
  return base.replace(/[\\/:*?"<>|]/g, '_');
}

export async function downloadFile(item) {
  if (!DOWNLOADS_DIR.exists) {
    DOWNLOADS_DIR.create({ intermediates: true, idempotent: true });
  }

  const destination = new File(DOWNLOADS_DIR, safeFileName(item.name));
  const headers = await getAuthHeader();

  const file = await File.downloadFileAsync(
    fileUrl('download', item.id),
    destination,
    { headers, idempotent: true }
  );

  return file.uri;
}
