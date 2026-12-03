export function parseArgs(argv) {
  return { flags: {}, positionals: [...argv] };
}
