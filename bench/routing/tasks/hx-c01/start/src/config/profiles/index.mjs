import euWest from "./eu-west.mjs";
import usEast from "./us-east.mjs";

const table = { "eu-west": euWest, "us-east": usEast };

export function profileLayer(name = process.env.APP_PROFILE) {
  return table[name] ?? {};
}
