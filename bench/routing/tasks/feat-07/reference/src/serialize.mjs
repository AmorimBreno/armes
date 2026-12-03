import { createTodo } from "./todo.mjs";
import { validateTodo } from "./validate.mjs";

export function serialize(state) {
  return JSON.stringify({ version: 1, nextId: state.nextId, todos: state.todos });
}

export function deserialize(text) {
  const raw = JSON.parse(text);
  const todos = raw.todos.map((t) => createTodo(t));
  for (const t of todos) {
    const errs = validateTodo(t);
    if (errs.length) throw new Error(`invalid todo ${t.id}: ${errs.join("; ")}`);
  }
  return { nextId: raw.nextId, todos };
}
