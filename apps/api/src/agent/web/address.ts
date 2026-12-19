import { ToolError } from "../workspace";

/** Use HTTPS for bare domains and HTTP for local development servers. */
export function browserAddress(raw: string): string {
  const address = raw.trim();
  if (!address || /[\u0000-\u001f\u007f\\]/.test(address)) {
    throw new ToolError("Enter a valid web address.");
  }
  const explicit = /^https?:\/\//i.test(address);
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/?#]|$)/i.test(address);
  if (!explicit && !local && !/^(?:[^\s:/?#@]+\.)+[^\s:/?#@]+(?=[:/?#]|$)/u.test(address)) {
    throw new ToolError("Only http and https addresses can be opened.");
  }
  let parsed: URL;
  try {
    parsed = new URL(explicit ? address : (local ? "http://" : "https://") + address);
  } catch {
    throw new ToolError("Enter a valid web address.");
  }
  if (parsed.username || parsed.password) throw new ToolError("Remove login details from the address.");
  return parsed.href;
}
