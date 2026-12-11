const MAX_ENTRIES = 200;

function record(session, entry) {
  session.log.push({ t: new Date().toISOString(), ...entry });

  if (session.log.length > MAX_ENTRIES) session.log.shift();
}

function list(session) {
  return session.log.slice().reverse();
}

function clear(session) {
  session.log = [];
}

module.exports = { record, list, clear };
