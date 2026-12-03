export function fetchAllUsers(call) {
  const res = call({});
  if (res.status !== 200) throw new Error(res.body.error);
  return res.body.users;
}
