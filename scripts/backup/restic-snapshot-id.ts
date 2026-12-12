import { stdin } from "bun";

const [, , mode] = process.argv;
const input = await stdin.text();
let id: unknown;

switch (mode) {
  case "parent": {
    const snapshots: { id: string; time: string }[] = JSON.parse(input);
    snapshots.sort(
      (left, right) => Date.parse(right.time) - Date.parse(left.time)
    );
    if (snapshots.length === 0) {
      process.exit(0);
    }
    id = snapshots[0]?.id;
    break;
  }
  case "backup": {
    const messages: { message_type: string; snapshot_id?: string }[] = input
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    id = messages.find(
      (message) => message.message_type === "summary"
    )?.snapshot_id;
    break;
  }
  default:
    throw new Error("Expected parent or backup restic output");
}

if (typeof id !== "string" || !/^[a-f0-9]{64}$/u.test(id)) {
  throw new Error(`Missing or invalid ${mode} snapshot ID in restic output`);
}
process.stdout.write(`${id}\n`);
