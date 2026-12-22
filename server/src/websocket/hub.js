export class MatchHub {
  constructor() {
    this.matches = new Map();
  }

  add(matchId, client) {
    let clients = this.matches.get(matchId);
    if (!clients) {
      clients = new Set();
      this.matches.set(matchId, clients);
    }
    clients.add(client);
    return clients.size;
  }

  remove(matchId, client) {
    const clients = this.matches.get(matchId);
    if (!clients) return 0;
    clients.delete(client);
    if (clients.size === 0) this.matches.delete(matchId);
    return clients.size;
  }

  count(matchId) {
    return this.matches.get(matchId)?.size ?? 0;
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
      if (client.ws.readyState === 1) {
        client.ws.send(data);
        sent += 1;
      }
    }

    return sent;
  }
}
