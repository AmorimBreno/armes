async function f() {
  console.log("f:1");
  await null;
  console.log("f:2");
}

console.log("inicio");
setTimeout(() => console.log("timeout"), 0);
Promise.resolve().then(() => console.log("p1")).then(() => console.log("p2"));
process.nextTick(() => console.log("tick"));
f().then(() => console.log("f-done"));
queueMicrotask(() => console.log("qm"));
console.log("fim");
