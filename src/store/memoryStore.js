const crypto = require('crypto');

/**
 * In-memory data structures for users and events.
 * Arrays and objects are used directly instead of an external database.
 */
const users = [];
const events = [];

/**
 * Generates a unique identifier.
 * @returns {string}
 */
function generateId() {
  return crypto.randomUUID();
}

/**
 * Clears all in-memory data (used in automated tests).
 */
function resetStore() {
  users.length = 0;
  events.length = 0;
}

module.exports = {
  users,
  events,
  generateId,
  resetStore,
};
