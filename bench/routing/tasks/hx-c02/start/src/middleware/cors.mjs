export async function cors(req, res, next) {
  res.set("access-control-allow-origin", req.headers?.origin ?? "*");
  await next();
}
