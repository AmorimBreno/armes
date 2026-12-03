import { createClient } from "../src/client.mjs";

const client = createClient({ baseUrl: "https://example.com", retries: 2 });
console.log(await client.get("/ping"));
