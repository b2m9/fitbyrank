// Usage: vp run mutate
// Changes `src` in one place at a time and runs the tests on each result. A
// change that fails no test shows a gap in them, or it has a reason in EXPLAINED.

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { parseSync, Visitor } from "vite-plus";

/** The changes that fail no test, by the reason why. The tests pass, or crash where it says so. */
const EXPLAINED: Readonly<Record<string, readonly string[]>> = {
  "Without hysteresis there are no previous ranks, so nothing needs the margin.": [
    "src/declutter.ts: const margin = hysteresis ? hysteresis.margin : [0 → 1];",
  ],
  "Ids are unique, so two are never equal.": [
    "src/declutter.ts: Number(a.id [> → >=] b.id) - Number(a.id < b.id)",
    "src/declutter.ts: Number(a.id > b.id) - Number(a.id [< → <=] b.id)",
  ],
  "This default is only checked for being finite.": [
    "src/validate.ts: for (const { id, variants, priority = [0 → 1], required } of items) {",
  ],
  "Every placed box is checked instead of those nearby, and `collides` still decides.": [
    "src/occupancy.ts: [this.#reach = reach; → ;]",
    "src/occupancy.ts: [this.#cellSize = longestSides / boxes.length + reach || 1; → ;]",
    "src/occupancy.ts: if ([!keys → true]) {",
    "src/occupancy.ts: const groups = [keys → false]",
    "src/occupancy.ts: if ([!(columns * rows <= MAX_CELLS) → true]) return undefined;",
  ],
  "The cells differ in size or number, or give way to checking every box, and `collides` still decides.":
    [
      "src/occupancy.ts: const MAX_CELLS = [64 → 65];",
      "src/occupancy.ts: const longestSides = boxes.reduce((sum, { width, height }) => sum + Math.max(width, height), [0 → 1]);",
      "src/occupancy.ts: this.#cellSize = longestSides [/ → *] boxes.length + reach || 1;",
      "src/occupancy.ts: this.#cellSize = longestSides / boxes.length + reach [|| → &&] 1;",
      "src/occupancy.ts: this.#cellSize = longestSides / boxes.length + reach || [1 → 2];",
      "src/occupancy.ts: const columns = Math.floor((x + width + threshold) / this.#cellSize) - left + [1 → 2];",
      "src/occupancy.ts: const rows = Math.floor((y + height + threshold) / this.#cellSize) - top + [1 → 2];",
      "src/occupancy.ts: if (!(columns * rows [<= → <] MAX_CELLS)) return undefined;",
      "src/occupancy.ts: for (let i = 0; i [< → <=] columns; i++) {",
      "src/occupancy.ts: for (let j = 0; j [< → <=] rows; j++) keys.push(`${left + i},${top + j}`);",
    ],
  "Without the limit on cells, the grid lists them until the memory runs out.": [
    "crashes: src/occupancy.ts: if ([!(columns * rows <= MAX_CELLS) → false]) return undefined;",
    "crashes: src/occupancy.ts: if (!(columns [* → /] rows <= MAX_CELLS)) return undefined;",
  ],
};

const SWAPS: Readonly<Record<string, string>> = {
  "<": "<=",
  "<=": "<",
  ">": ">=",
  ">=": ">",
  "===": "!==",
  "!==": "===",
  "+": "-",
  "-": "+",
  "*": "/",
  "/": "*",
  "&&": "||",
  "||": "&&",
  "??": "&&",
};

interface Span {
  readonly start: number;
  readonly end: number;
}

interface Mutant {
  readonly file: string;
  /** The changed line, as in `if (a [< → <=] b) {`. */
  readonly name: string;
  readonly code: string;
}

const copies = mkdtempSync(join(tmpdir(), "fitbyrank-mutation-"));
/**
 * All that the tests read. After taking this copy, a run neither reads nor
 * writes the checkout, apart from the dependencies the tests load.
 */
const unchanged = join(copies, "unchanged");

function mutantsOf(file: string): Mutant[] {
  const source = readFileSync(join(unchanged, file), "utf8");
  const mutants: Mutant[] = [];
  const replace = ({ start, end }: Span, to: string) => {
    const before = source.slice(source.lastIndexOf("\n", start) + 1, start).trimStart();
    const after = source.slice(end).split("\n", 1)[0]!;
    const from = source.slice(start, end);
    mutants.push({
      file,
      name: `${file}: ${before}[${from} → ${to}]${after}`,
      code: source.slice(0, start) + to + source.slice(end),
    });
  };
  const swap = (node: { operator: string; left: Span }) => {
    const to = SWAPS[node.operator];
    const start = source.indexOf(node.operator, node.left.end);
    if (to) replace({ start, end: start + node.operator.length }, to);
  };
  const force = ({ test }: { test: Span }) => {
    replace(test, "true");
    replace(test, "false");
  };

  new Visitor({
    BinaryExpression: swap,
    LogicalExpression: swap,
    IfStatement: force,
    ConditionalExpression: force,
    ExpressionStatement: (node) => replace(node, ";"),
    // A copy becomes the original.
    ArrayExpression(node) {
      const [first] = node.elements;
      if (node.elements.length === 1 && first?.type === "SpreadElement") {
        replace(node, source.slice(first.argument.start, first.argument.end));
      }
    },
    Literal(node) {
      if (typeof node.value === "number") replace(node, `${node.value + 1}`);
    },
  }).visit(parseSync(file, source).program);
  return mutants;
}

/**
 * `ulimit` ends a change that loops forever; a timeout would report a slow test
 * as a failed one. Stopping at the first failure can leave it out of the
 * report, so this stops at the second. The caches and the compiled config would
 * land in the shared `node_modules`.
 */
const COMMAND =
  "ulimit -t 60 && exec node_modules/.bin/vp test run --bail 2 --testTimeout=0 " +
  "--configLoader native --no-cache --no-fsModuleCache --reporter=json --outputFile=report.json";

/** The seed is fixed, so that every run finds the same, and the heap is small, so that it fills soon. */
const env = { ...process.env, FUZZ_SEED: "1", NODE_OPTIONS: "--max-old-space-size=512" };

/** Runs the tests in a copy. */
async function test(directory: string): Promise<"pass" | "fail" | "crash"> {
  const report = join(directory, "report.json");
  rmSync(report, { force: true });
  const code = await new Promise((resolve, reject) => {
    const tests = spawn("sh", ["-c", COMMAND], { cwd: directory, env, stdio: "ignore" });
    tests.on("error", reject).on("close", resolve);
  });
  if (code === 0) return "pass";
  // Only a failed test has noticed something. A crash exits with the same code,
  // and leaves no report or a part of one.
  try {
    return JSON.parse(readFileSync(report, "utf8")).numFailedTests > 0 ? "fail" : "crash";
  } catch {
    return "crash";
  }
}

const unnoticed: string[] = [];

/** Takes changes from the queue that all workers share, and tests them in a copy of its own. */
async function work(worker: number, queue: Iterable<Mutant>): Promise<void> {
  const directory = join(copies, `${worker}`);
  cpSync(unchanged, directory, { recursive: true });
  for (const { file, name, code } of queue) {
    writeFileSync(join(directory, file), code);
    const result = await test(directory);
    if (result === "pass") unnoticed.push(name);
    if (result === "crash") unnoticed.push(`crashes: ${name}`);
    cpSync(join(unchanged, file), join(directory, file));
  }
}

try {
  mkdirSync(unchanged);
  // -L copies what a link points to, so that no change is written through one.
  const inputs = ["src", "test", "README.md", "package.json", "vite.config.ts"];
  execFileSync("cp", ["-RL", ...inputs, unchanged]);
  symlinkSync(join(process.cwd(), "node_modules"), join(unchanged, "node_modules"));

  // Otherwise a test that always fails would seem to notice every change.
  assert.equal(await test(unchanged), "pass", "The tests don't pass on the unchanged source");

  const mutants = readdirSync(join(unchanged, "src")).flatMap((name) =>
    mutantsOf(join("src", name)),
  );
  const queue = mutants.values();
  const workers = Array.from({ length: Math.ceil(availableParallelism() / 2) }, (_, worker) =>
    work(worker, queue),
  );
  // When one worker fails, the others still run tests in their copies.
  await Promise.allSettled(workers);
  await Promise.all(workers);
  console.log(`${mutants.length} changes, ${unnoticed.length} fail no test`);
} finally {
  rmSync(copies, { recursive: true });
}

assert.deepEqual(unnoticed.sort(), Object.values(EXPLAINED).flat().sort());
