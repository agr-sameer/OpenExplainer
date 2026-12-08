const [a, b] = process.versions.node.split(".").map(Number);
if (!(a > 20 || (a === 20 && b >= 11))) {
  console.error(`Node.js ${process.versions.node} is too old. Install Node 20.11 or newer, delete studio/node_modules, then run again.`);
  process.exit(1);
}
