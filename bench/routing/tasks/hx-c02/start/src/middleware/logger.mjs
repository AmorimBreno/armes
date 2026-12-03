export async function logger(req, res, next) {
  req.startedAt = req.startedAt ?? 0;
  await next();
  res.set("x-handled", "1");
}
