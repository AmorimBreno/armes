import * as users from "./users.mjs";
import { handle } from "./api.mjs";

const id = Number(process.argv[2] ?? 1);
console.log(handle("user", id).name, "de", users.getUsrCount(), "|", users.fetchUser(id).id);
