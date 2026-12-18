export function requireAdmin(req, res, next) {
  if (req.session && req.session.user) {
    return next();
  }
  if (req.path.startsWith('/api/') || req.xhr || req.headers.accept?.includes('application/json')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  return res.redirect('/admin/login');
}

export function attachUser(req, res, next) {
  res.locals.user = req.session?.user || null;
  res.locals.brandName = req.app.locals.brandName;
  res.locals.brandUnit = req.app.locals.brandUnit;
  next();
}
