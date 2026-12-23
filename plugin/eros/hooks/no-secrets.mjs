#!/usr/bin/env node
// EROS team rule 5 ("No key in the plugin, in a skill, in git, in a log or in a chat"): block tool calls that
// would put a vendor key into the conversation. Exit 2 refuses the call and shows the reason to Claude.
import { readFileSync } from "node:fs";

const SECRET_FILE = /(^|[\/\s"'=])\.env(\.[\w-]+)?(\s|$|["'])|credentials\.json|service[-_]account.*\.json|\.pem\b/i;
const PRINTS = /\b(echo|printf|printenv|env|set|export\s+-p|cat|less|more|head|tail|grep|rg|sed|awk)\b/;

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}
const tool = input.tool_name;
const args = input.tool_input ?? {};
const refuse = (why) => {
  process.stderr.write(`Blocked by eros no-secrets hook: ${why} Keys stay on the Production API server (team rule 5).\n`);
  process.exit(2);
};

if (tool === "Read" && SECRET_FILE.test(` ${args.file_path ?? ""} `)) refuse(`reading ${args.file_path} would put a key in the chat.`);
if (tool === "Grep" && SECRET_FILE.test(` ${args.path ?? ""} ${args.glob ?? ""} `)) refuse("searching a key file would put a key in the chat.");
if (tool === "Bash") {
  const command = String(args.command ?? "");
  if (SECRET_FILE.test(` ${command} `) && PRINTS.test(command) && !/--experimental-strip-types|node\s|npm\s/.test(command)) {
    refuse("this command prints a key file.");
  }
  if (/(^|[;&|]\s*)(printenv|env)\s*($|\|)/.test(command)) refuse("printing the whole environment would show keys.");
  if (/\b(echo|printf)\b[^|;&]*\$\{?[A-Z0-9_]*(API_KEY|SECRET|TOKEN|PASSWORD)/.test(command)) refuse("this command prints a key variable.");
}
process.exit(0);
