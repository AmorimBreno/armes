export class ConfigError extends Error {
  constructor(message) { super(message); this.name = "ConfigError"; }
}
export class TicketError extends Error {
  constructor(message) { super(message); this.name = "TicketError"; }
}
