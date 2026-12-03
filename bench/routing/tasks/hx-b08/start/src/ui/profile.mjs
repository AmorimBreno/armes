import { formatDate } from "../format.mjs";

export function renderProfile({ name, memberSince }) {
  return [`Hello, ${name}!`, `Member since ${formatDate(memberSince, "long")}`].join("\n");
}
