export function makeCustomer(id, tags = []) {
  return { id, tags: new Set(tags) };
}

export function promote(customer, tag) {
  customer.tags.add(tag);
  return customer;
}
