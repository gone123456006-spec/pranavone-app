'use client';

import { useEffect } from 'react';
import { ToastViewport } from '@/components/ui';
import { UploadTray } from '@/components/upload-tray';
import { useAdminStore } from '@/store/admin.store';
import { useUploadStore } from '@/store/upload.store';

export function GlobalUploadManager() {
  const adminId = useAdminStore((s) => s.admin?.id);
  const hydrateAndRecoverUploads = useUploadStore(
    (s) => s.hydrateAndRecoverUploads,
  );
  const handleConnectivityRestored = useUploadStore(
    (s) => s.handleConnectivityRestored,
  );
  const setOnline = useUploadStore((s) => s.setOnline);

  useEffect(() => {
    void hydrateAndRecoverUploads(adminId);
  }, [adminId, hydrateAndRecoverUploads]);

  useEffect(() => {
    const onOnline = () => handleConnectivityRestored();
    const onOffline = () => setOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleConnectivityRestored, setOnline]);

  return (
    <>
      <UploadTray />
      <ToastViewport />
    </>
  );
}
