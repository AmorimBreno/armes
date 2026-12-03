export function validateTodo(todo) {
  const errors = [];
  if (!Number.isInteger(todo.id) || todo.id < 1) errors.push("id must be a positive integer");
  if (typeof todo.title !== "string" || todo.title.trim() === "") errors.push("title must be a non-empty string");
  if (typeof todo.done !== "boolean") errors.push("done must be a boolean");
  if (!["low", "normal", "high"].includes(todo.priority)) errors.push("priority must be low, normal or high");
  return errors;
}
