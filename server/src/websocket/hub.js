const DEFAULT_MAX_BUFFERED_EVENTS = 1000;

export class MatchHub {
  constructor({ maxBufferSize, maxBufferedEvents } = {}) {
    this.matches = new Map();
    this.users = new Map();
    this.remoteCounts = new Map();
    this.onCountChange = null;
    const configured = Number(maxBufferSize ?? maxBufferedEvents ?? DEFAULT_MAX_BUFFERED_EVENTS);
    this.maxBufferedEvents =
      Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_MAX_BUFFERED_EVENTS;
  }

  setCountListener(listener) {
    this.onCountChange = typeof listener === 'function' ? listener : null;
  }

  add(matchId, client) {
    let clients = this.matches.get(matchId);
    if (!clients) {
      clients = new Set();
      this.matches.set(matchId, clients);
    }
    clients.add(client);
    this.onCountChange?.(matchId, clients.size);
    return clients.size;
  }

  remove(matchId, client) {
    const clients = this.matches.get(matchId);
    if (!clients) return 0;
    clients.delete(client);
    if (clients.size === 0) this.matches.delete(matchId);
    this.onCountChange?.(matchId, clients.size);
    return clients.size;
  }

  addUser(userId, client) {
    if (!userId) return 0;
    let clients = this.users.get(String(userId));
    if (!clients) {
      clients = new Set();
      this.users.set(String(userId), clients);
    }
    clients.add(client);
    return clients.size;
  }

  removeUser(userId, client) {
    const clients = this.users.get(String(userId));
    if (!clients) return 0;
    clients.delete(client);
    if (clients.size === 0) this.users.delete(String(userId));
    return clients.size;
  }

  userCount(userId) {
    return this.users.get(String(userId))?.size ?? 0;
  }

  broadcastUser(userId, payload) {
    const clients = this.users.get(String(userId));
    if (!clients || clients.size === 0) return 0;
    const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
    let sent = 0;
    for (const client of clients) {
      if (client.ws.readyState !== 1) continue;
      client.ws.send(data);
      sent += 1;
    }
    return sent;
  }

  localCount(matchId) {
    return this.matches.get(matchId)?.size ?? 0;
  }

  setRemoteCount(matchId, origin, count) {
    let counts = this.remoteCounts.get(matchId);
    if (!counts) {
      counts = new Map();
      this.remoteCounts.set(matchId, counts);
    }
    if (Number.isInteger(count) && count > 0) {
      counts.set(origin, count);
    } else {
      counts.delete(origin);
      if (counts.size === 0) this.remoteCounts.delete(matchId);
    }
  }

  count(matchId) {
    let total = this.localCount(matchId);
    const remote = this.remoteCounts.get(matchId);
    if (remote) {
      for (const count of remote.values()) total += count;
    }
    return total;
  }

  activeMatches() {
    return [...new Set([...this.matches.keys(), ...this.remoteCounts.keys()])];
  }

  *clients() {
    for (const clients of this.matches.values()) {
      for (const client of clients) yield client;
    }
    for (const clients of this.users.values()) {
      for (const client of clients) yield client;
    }
  }

  totalClients() {
    let total = 0;
    for (const clients of this.matches.values()) total += clients.size;
    for (const clients of this.users.values()) total += clients.size;
    return total;
  }

  broadcast(matchId, payload) {
    const clients = this.matches.get(matchId);
    if (!clients || clients.size === 0) return 0;

    const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
    let sent = 0;

    for (const client of clients) {
      if (client.ws.readyState !== 1) continue;
      if (client.replaying) {
        if (!Array.isArray(client.buffer)) client.buffer = [];
        if (client.buffer.length >= this.maxBufferedEvents) {
          client.buffer.splice(0, client.buffer.length - this.maxBufferedEvents + 1);
        }
        client.buffer.push(payload);
        sent += 1;
        continue;
      }
      client.ws.send(data);
      sent += 1;
    }

    return sent;
  }
}
