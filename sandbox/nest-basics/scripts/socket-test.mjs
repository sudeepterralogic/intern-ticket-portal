// Socket.io test client for real-time ticket updates.
//
//   npm run test:socket            (backend must be running)
//
// It acts like several browsers at once:
//   1. connects WITHOUT / with a WRONG / with an EXPIRED token -> must be refused
//   2. connects as Admin, the ticket's creator, the assigned Agent,
//      another Agent and another User
//   3. everyone tries to join the room of one test ticket -> only allowed people get in
//   4. changes the status and adds a reply over normal HTTP
//      -> checks WHO received "ticket-updated" (and who did not)
//
// It creates a temporary ticket and users, and deletes them at the end.
// The expired token needs JWT_SECRET, which `npm run test:socket` loads from .env.

import jwt from 'jsonwebtoken';
import { io } from 'socket.io-client';

const SERVER = process.env.SOCKET_URL ?? 'http://localhost:3000';
const API = `${SERVER}/api`;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME ?? 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'admin@123';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- small helpers ----------

async function call(method, path, token, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function login(username, password) {
  const res = await call('POST', '/auth/login', null, { username, password });
  if (res.status !== 200) throw new Error(`Login failed for ${username}: ${res.status}`);
  return { token: res.data.access_token, id: res.data.user.id };
}

// Connect one "browser". Resolves with the socket, or with the refusal message.
function connect(name, token) {
  return new Promise((resolve) => {
    const socket = io(SERVER, {
      auth: token === undefined ? {} : { token },
      transports: ['websocket'],
      reconnection: false,
    });
    socket.received = []; // every "ticket-updated" this browser gets

    socket.on('ticket-updated', (event) => {
      socket.received.push(event);
      console.log(`   📨 ${name.padEnd(13)} got ticket-updated: ${event.type} -> ${event.status}`);
    });
    socket.on('connect', () => resolve({ socket, error: null }));
    socket.on('connect_error', (err) => resolve({ socket: null, error: err.message }));
  });
}

let checks = 0;
let failures = 0;
function check(label, ok, detail) {
  checks += 1;
  if (!ok) failures += 1;
  console.log(`${ok ? '✅ PASS' : '❌ FAIL'}  ${label}${detail ? `  ->  ${detail}` : ''}`);
}

// ---------- the test ----------

const tempUserIds = [];
let ticketNumber;
let admin;
const sockets = [];

try {
  admin = await login(ADMIN_USERNAME, ADMIN_PASSWORD);

  // Temporary people
  const stamp = Date.now();
  const people = {};
  for (const [key, role] of [
    ['creator', 'User'],
    ['assignedAgent', 'Agent'],
    ['otherAgent', 'Agent'],
    ['otherUser', 'User'],
  ]) {
    const username = `sockettest_${key.toLowerCase()}_${stamp}`;
    const password = 'SocketTest123';
    const created = await call('POST', '/users', admin.token, {
      name: `Socket Test ${key}`,
      username,
      email: `${username}@example.com`,
      password,
      role,
    });
    if (created.status !== 201) throw new Error(`Could not create ${key}: ${JSON.stringify(created.data)}`);
    tempUserIds.push(created.data.id);
    people[key] = { ...(await login(username, password)), username };
  }

  // A test ticket: created by "creator", assigned to "assignedAgent"
  const categories = await call('GET', '/categories', admin.token);
  const ticket = await call('POST', '/tickets', people.creator.token, {
    title: 'Socket test ticket',
    description: 'Created by scripts/socket-test.mjs, deleted at the end',
    category: categories.data[0].id,
  });
  if (ticket.status !== 201) throw new Error(`Could not create ticket: ${JSON.stringify(ticket.data)}`);
  ticketNumber = ticket.data.ticketNumber;
  await call('PATCH', `/tickets/${ticketNumber}/assign`, admin.token, { assignedTo: people.assignedAgent.id });
  console.log(`\nTest ticket ${ticketNumber}: creator=${people.creator.username}, assigned=${people.assignedAgent.username}\n`);

  // ---------- 1. JWT is checked on connect ----------
  console.log('1) Connect: the JWT is checked');
  const expired = process.env.JWT_SECRET
    ? jwt.sign({ sub: String(admin.id), username: 'admin', role: 'Admin' }, process.env.JWT_SECRET, { expiresIn: -60 })
    : null;
  for (const [label, token] of [
    ['no token', undefined],
    ['wrong token', 'not-a-real-token'],
    ...(expired ? [['expired token', expired]] : []),
  ]) {
    const result = await connect(label, token);
    result.socket?.disconnect();
    check(`${label.padEnd(13)} is refused`, result.error !== null, result.error ?? 'CONNECTED (should not!)');
  }

  const browsers = {};
  for (const [name, token] of [
    ['admin', admin.token],
    ['creator', people.creator.token],
    ['assignedAgent', people.assignedAgent.token],
    ['otherAgent', people.otherAgent.token],
    ['otherUser', people.otherUser.token],
  ]) {
    const result = await connect(name, token);
    check(`${name.padEnd(13)} connects with a valid token`, result.error === null, result.error);
    browsers[name] = result.socket;
    sockets.push(result.socket);
  }

  // ---------- 2. Join the ticket room only if allowed ----------
  console.log(`\n2) join-ticket ${ticketNumber}: only people who may see the ticket get in`);
  const shouldJoin = { admin: true, creator: true, assignedAgent: true, otherAgent: false, otherUser: false };
  for (const [name, allowed] of Object.entries(shouldJoin)) {
    const ack = await browsers[name].emitWithAck('join-ticket', ticketNumber);
    check(`${name.padEnd(13)} ${allowed ? 'can join   ' : 'is refused '}`, ack.ok === allowed, JSON.stringify(ack));
  }
  const missing = await browsers.admin.emitWithAck('join-ticket', 'TK-999999');
  check('TK-999999     -> not found', missing.ok === false && missing.error === 'Ticket not found', JSON.stringify(missing));
  const bad = await browsers.admin.emitWithAck('join-ticket', 'hello');
  check('"hello"       -> invalid', bad.ok === false, JSON.stringify(bad));

  const inRoom = ['admin', 'creator', 'assignedAgent'];
  const notInRoom = ['otherAgent', 'otherUser'];

  // Did exactly the right browsers receive one new event of this type?
  async function expectEvent(label, type, status) {
    await wait(500);
    for (const name of inRoom) {
      const event = browsers[name].received.find((e) => e.type === type && e.status === status);
      check(`${label}: ${name.padEnd(13)} received it`, Boolean(event));
    }
    for (const name of notInRoom) {
      check(`${label}: ${name.padEnd(13)} did NOT receive it`, browsers[name].received.length === 0);
    }
  }

  // ---------- 3. Status change -> event ----------
  console.log(`\n3) Assigned agent changes the status to IN_PROGRESS (HTTP PATCH)`);
  const statusRes = await call('PATCH', `/tickets/${ticketNumber}/status`, people.assignedAgent.token, { status: 'IN_PROGRESS' });
  check('PATCH /status returns 200', statusRes.status === 200, String(statusRes.status));
  await expectEvent('status', 'status', 'IN_PROGRESS');

  // ---------- 4. New reply -> event ----------
  console.log('\n4) Assigned agent adds a reply (HTTP POST)');
  const replyRes = await call('POST', `/tickets/${ticketNumber}/replies`, people.assignedAgent.token, { message: 'Working on it' });
  check('POST /replies returns 201', replyRes.status === 201, String(replyRes.status));
  await expectEvent('reply ', 'reply', 'WAITING_ON_USER');
  const replyEvent = browsers.creator.received.find((e) => e.type === 'reply');
  console.log('   Event the creator received:', JSON.stringify(replyEvent));

  // ---------- 5. A FAILED change sends nothing ----------
  console.log('\n5) A failed change sends NO event');
  const before = browsers.admin.received.length;
  const denied = await call('PATCH', `/tickets/${ticketNumber}/status`, people.creator.token, { status: 'CLOSED' });
  await wait(500);
  check('User changing status gets 403', denied.status === 403, String(denied.status));
  check('...and nobody receives an event', browsers.admin.received.length === before);

  // ---------- 6. leave-ticket ----------
  console.log('\n6) creator leaves the room, then the status changes again');
  await browsers.creator.emitWithAck('leave-ticket', ticketNumber);
  const creatorBefore = browsers.creator.received.length;
  await call('PATCH', `/tickets/${ticketNumber}/status`, admin.token, { status: 'CLOSED' });
  await wait(500);
  check('admin still receives it', browsers.admin.received.some((e) => e.status === 'CLOSED'));
  check('creator (left) does NOT receive it', browsers.creator.received.length === creatorBefore);

  console.log(
    failures === 0
      ? `\nAll ${checks} checks passed.`
      : `\n${failures} of ${checks} check(s) FAILED.`,
  );
  process.exitCode = failures === 0 ? 0 : 1;
} finally {
  // Clean up: sockets, the test ticket (its replies go with it), the temporary users
  for (const socket of sockets) socket?.disconnect();
  if (ticketNumber && admin) await call('DELETE', `/tickets/${ticketNumber}`, admin.token).catch(() => undefined);
  for (const id of tempUserIds) {
    await call('DELETE', `/users/${id}`, admin.token).catch(() => undefined);
  }
}
