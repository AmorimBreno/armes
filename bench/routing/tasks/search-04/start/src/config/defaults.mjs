export default {
  port: 3000,
  session: { ttlSeconds: 3600, cookieName: "sid", rolling: false },
  auth: { tokenTtlSeconds: 900 },
};
