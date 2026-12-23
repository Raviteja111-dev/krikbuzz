export class MatchHub {
  constructor() {
    this.matches = new Map();
    this.remoteCounts = new Map();
    this.onCountChange = null;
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
