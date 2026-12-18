'use strict';
const {randomBytes} = require('node:crypto');
const {createNight} = require('./night.cjs');

// A shop's private key stays in its tab. Only the guest key goes in the QR.
function rooms(now = Date.now, capacity = 4096, idle = 30 * 60_000) {
  const shops = new Map(), guests = new Map();
  function evict(room) {
    shops.delete(room.shop);
    guests.delete(room.guest);
  }
  function expire() {
    const cutoff = now() - idle;
    for (const room of shops.values()) {
      if (room.seen > cutoff) break;
      evict(room);
    }
  }
  function visit(key, isGuest, input) {
    expire();
    let room = (isGuest ? guests : shops).get(key);
    if (!room) {
      if (isGuest || input) return null;
      if (shops.size >= capacity) evict(shops.values().next().value);
      room = {shop:key, guest:randomBytes(16).toString('hex'), paired:false, view:createNight()};
      guests.set(room.guest, room);
    }
    room.seen = now();
    shops.delete(room.shop);
    shops.set(room.shop, room);
    if (isGuest) room.paired = true;
    const state = room.view(isGuest, input);
    return isGuest || !state.role ? state : {...state, invite:room.guest, paired:room.paired};
  }
  return {visit, expire};
}
module.exports = rooms;
