import { describeError, run } from "./run.js";

run(process.env).catch((err: unknown) => {
  console.log(`::error title=readme-badge-cards::${describeError(err).replace(/\r?\n/g, " ")}`);
  process.exitCode = 1;
});
