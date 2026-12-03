export const PRIORITIES = ["low", "normal", "high"];

export function createTodo({ id, title, done = false, priority = "normal" }) {
  return { id, title, done, priority };
}
