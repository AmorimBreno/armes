export function fetchAllUsers(call, { pageSize = 50 } = {}) {
  const all = [];
  let cursor;
  do {
    const res = call({ limit: pageSize, cursor });
    if (res.status !== 200) throw new Error(res.body.error);
    all.push(...res.body.users);
    cursor = res.body.nextCursor;
  } while (cursor);
  return all;
}
