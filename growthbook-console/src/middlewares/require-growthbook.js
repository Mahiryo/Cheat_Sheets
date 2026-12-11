module.exports = function requireGrowthBook(req, res, next) {
  if (!req.session.gb) return res.status(401).json({ error: "Conecte uma API key do GrowthBook primeiro." });

  next();
};
