import { createTodo } from "./todo.mjs";
import { validateTodo } from "./validate.mjs";
import { serialize, deserialize } from "./serialize.mjs";

// run(argv, jsonText) -> { out, json }. jsonText is the saved state (or null).
export function run(argv, jsonText = null) {
  const state = jsonText ? deserialize(jsonText) : { nextId: 1, todos: [] };
  const [cmd, ...rest] = argv;
  const rank = { low: 0, normal: 1, high: 2 };
  let out = "";
  if (cmd === "add") {
    const title = rest[0];
    const pi = rest.indexOf("--priority");
    const priority = pi >= 0 ? rest[pi + 1] : "normal";
    const todo = createTodo({ id: state.nextId, title, priority });
    const errs = validateTodo(todo);
    if (errs.length) throw new Error(errs.join("; "));
    state.todos.push(todo);
    state.nextId++;
    out = `added ${todo.id}`;
  } else if (cmd === "done") {
    const todo = state.todos.find((t) => t.id === Number(rest[0]));
    if (!todo) throw new Error(`no todo ${rest[0]}`);
    todo.done = true;
    out = `done ${todo.id}`;
  } else if (cmd === "list") {
    out = [...state.todos]
      .sort((a, b) => rank[b.priority] - rank[a.priority] || a.id - b.id)
      .map((t) => `${t.id}. [${t.done ? "x" : " "}] ${t.title} (${t.priority})`)
      .join("\n");
  } else {
    throw new Error(`unknown command: ${cmd}`);
  }
  return { out, json: serialize(state) };
}
