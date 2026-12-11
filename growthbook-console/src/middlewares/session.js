const crypto = require("crypto");

const sessions = new Map();

module.exports = function session(req, res, next) {
  const match = /(?:^|;\s*)gbc_sid=([a-f0-9]{48})/.exec(req.headers.cookie || "");

  let sid = match && match[1];

  if (!sid || !sessions.has(sid)) {
    sid = crypto.randomBytes(24).toString("hex");

    sessions.set(sid, { log: [] });

    res.setHeader("Set-Cookie", `gbc_sid=${sid}; HttpOnly; SameSite=Strict; Path=/`);
  }

  req.session = sessions.get(sid);

  next();
};
