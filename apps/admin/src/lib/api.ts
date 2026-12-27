import axios from 'axios';

export const ADMIN_API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5001/api/v1';

export const adminApi = axios.create({
  baseURL: ADMIN_API_BASE,
  withCredentials: true,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

adminApi.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = window.sessionStorage.getItem('pranavone_admin_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const selectedTeacher = window.sessionStorage.getItem(
      'pranavone_selected_teacher',
    );
    const reqUrl = String(config.url ?? '');
    if (
      selectedTeacher &&
      selectedTeacher !== 'all' &&
      (config.method ?? 'get').toLowerCase() === 'get' &&
      (reqUrl.startsWith('/admin/dashboard') ||
        reqUrl.startsWith('/admin/courses') ||
        reqUrl.startsWith('/admin/students'))
    ) {
      config.params = {
        ...(typeof config.params === 'object' && config.params !== null
          ? config.params
          : {}),
        teacherId: selectedTeacher,
      };
    }
  }
  return config;
});

adminApi.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (
      typeof window !== 'undefined' &&
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      !window.location.pathname.startsWith('/login') &&
      !window.location.pathname.startsWith('/register') &&
      !window.location.pathname.startsWith('/portal-admin-x9k2')
    ) {
      window.sessionStorage.removeItem('pranavone_admin_token');
      window.location.replace('/login');
    }
    return Promise.reject(error);
  },
);

export type UploadFolder = 'thumbnails' | 'videos' | 'pdfs' | 'notifications';

export async function uploadMediaFile(
  file: File,
  folder: UploadFolder,
  onProgress?: (pct: number) => void,
): Promise<{ fileKey: string; publicUrl: string; sizeBytes: number }> {
  // Check presigned cloud storage mode first
  const presignRes = await adminApi.post('/admin/storage/presign', {
    folder,
    fileName: file.name,
    contentType: file.type || 'application/octet-stream',
  });

  const presignData = presignRes.data.data as {
    mode: 'firebase' | 'local';
    uploadUrl: string;
    fileKey: string;
    publicUrl: string;
  };

  if (presignData.mode === 'firebase') {
    await axios.put(presignData.uploadUrl, file, {
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      onUploadProgress: (evt) => {
        if (evt.total && onProgress) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    });
    return {
      fileKey: presignData.fileKey,
      publicUrl: presignData.publicUrl,
      sizeBytes: file.size,
    };
  }

  // Multipart upload through backend storage handler
  const form = new FormData();
  form.append('folder', folder);
  form.append('file', file);

  const uploadRes = await adminApi.post('/admin/storage/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (evt) => {
      if (evt.total && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    },
  });

  return uploadRes.data.data as {
    fileKey: string;
    publicUrl: string;
    sizeBytes: number;
  };
}

export async function getAdminSignedMediaUrl(fileKey: string): Promise<string> {
  const res = await adminApi.get('/admin/storage/signed-read', {
    params: { key: fileKey },
  });
  return (res.data.data as { url: string }).url;
}
