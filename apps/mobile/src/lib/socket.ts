import { io, type Socket } from 'socket.io-client';
import { useAuthStore } from '@/store/auth.store';
import { API_BASE_URL } from './api';

let socketInstance: Socket | null = null;
let connectedToken: string | null = null;

function resolveSocketOrigin(): string {
  return API_BASE_URL.replace(/\/api\/v1\/?$/, '');
}

/**
 * Returns a shared real-time Socket.IO connection authenticated with the student's JWT.
 * Reconnects automatically if the access token changes (e.g. after login/refresh).
 */
export function getMobileSocket(): Socket {
  const token = useAuthStore.getState().accessToken ?? '';

  if (socketInstance && connectedToken === token) {
    if (!socketInstance.connected) {
      socketInstance.connect();
    }
    return socketInstance;
  }

  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }

  connectedToken = token;
  socketInstance = io(resolveSocketOrigin(), {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1500,
    reconnectionAttempts: Infinity,
  });

  return socketInstance;
}

export function disconnectMobileSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
    connectedToken = null;
  }
}
