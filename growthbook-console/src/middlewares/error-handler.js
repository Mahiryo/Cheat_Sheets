module.exports = function errorHandler(err, req, res, _next) {
  const status =
    err.status && err.status >= 400 && err.status < 600 ? err.status : err.sqlMessage ? 400 : 500;

  if (status >= 500 && !err.status) console.error(err);

  res.status(status).json({ error: err.sqlMessage || err.message, details: err.details || err.body || null });
};
