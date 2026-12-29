import { io, type Socket } from 'socket.io-client';

import { API_URL, getAccessToken, refreshAccessToken } from './http';

// THE ONE Socket.io connection of this browser tab.
//
// It is created once and kept in this module (not in a component), so
// re-renders, StrictMode and opening many tickets never open a 2nd socket.
// Components only call getSocket() and add / remove their listeners.
//
//   connectSocket()     after login / session restore  (App.tsx)
//   disconnectSocket()  on logout                      (App.tsx)
//
// Events from the server:
//   ticket-updated  a ticket you joined changed (status / reply)
//   notification    a new item for YOUR bell

// "http://localhost:3000/api" -> "http://localhost:3000"
const SOCKET_URL = API_URL.replace(/\/api\/?$/, '');

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(SOCKET_URL, {
      autoConnect: false, // only connect once we are logged in
      transports: ['websocket'],
      // A FUNCTION, so every (re)connect sends the NEWEST access token
      // (it changes every 15 minutes), not the one from the first connect.
      auth: (cb) => cb({ token: getAccessToken() }),
    });

    // The server refuses an expired token. Get a new one from the refresh
    // cookie and connect again (once; if refresh fails we are logged out).
    socket.on('connect_error', async (err) => {
      if (err.message !== 'Invalid or expired token') return;
      const session = await refreshAccessToken();
      if (session) socket?.connect();
    });
  }
  return socket;
}

export function connectSocket() {
  const s = getSocket();
  // active = connected OR already trying -> don't start a second attempt
  if (!s.active) s.connect();
}

export function disconnectSocket() {
  socket?.disconnect();
}
