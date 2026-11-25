import { copyFile, readdir, readFile } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// Copies each export/*.wwfirehose.csv file (written by
// `bun tools/import-stories.ts --generate --propose`) over the file with the
// same name in the curioordinates project. A file with no copy there yet goes
// beside the local-llm-agent file for the same tag, <tag>.firehose.verified.csv,
// if there is one (that is the tag's folder). Others are only reported.
//
//   bun tools/publish-firehose.ts [--dry-run]
//
// Adapted from publish-firehose.ts in the local-llm-agent project.
const DESTINATION_DIRECTORY = "/Users/Shared/projects/curioordinates.github.io";
const SKIPPED_DIRECTORIES = new Set([".git", "node_modules"]);

const dryRun = process.argv.includes("--dry-run");
const outputDirectory = fileURLToPath(
  new URL("../export", import.meta.url),
);

async function findFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) {
        files.push(...(await findFiles(path)));
      }
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
}

const destinations = new Map<string, string[]>();
for (const path of await findFiles(DESTINATION_DIRECTORY)) {
  const name = basename(path);
  destinations.set(name, [...(destinations.get(name) ?? []), path]);
}

const sources = (await readdir(outputDirectory))
  .filter((name) => name.endsWith(".wwfirehose.csv"))
  .sort();

const copied: string[] = [];
const unchanged: string[] = [];
const notFound: string[] = [];
const ambiguous: string[] = [];

for (const name of sources) {
  const source = join(outputDirectory, name);
  let matches = destinations.get(name) ?? [];
  if (matches.length === 0) {
    // not placed yet: put it in the folder of the same tag's local-llm-agent file
    const tag = name.slice(0, -".wwfirehose.csv".length);
    const folders = (destinations.get(`${tag}.firehose.verified.csv`) ?? []).map(dirname);
    matches = folders.map((folder) => join(folder, name));
  }
  if (matches.length === 0) {
    notFound.push(name);
    continue;
  }
  if (matches.length > 1) {
    ambiguous.push(
      `${name}: ${matches.map((path) => relative(DESTINATION_DIRECTORY, path)).join(", ")}`,
    );
    continue;
  }
  const destination = matches[0];
  const shown = relative(DESTINATION_DIRECTORY, destination);
  const existing = await readFile(destination).catch(() => undefined);
  if (existing && (await readFile(source)).equals(existing)) {
    unchanged.push(shown);
    continue;
  }
  if (!dryRun) await copyFile(source, destination);
  copied.push(shown);
}

const list = (title: string, items: string[]) => {
  if (items.length === 0) return;
  console.log(`\n${title} (${items.length}):`);
  for (const item of items) console.log(`  ${item}`);
};

console.log(`Destination: ${DESTINATION_DIRECTORY}${dryRun ? " (dry run)" : ""}`);
list(dryRun ? "Would copy" : "Copied", copied);
list("Unchanged", unchanged);
list("Several files with this name, skipped", ambiguous);
list("No file with this name at the destination; place the first one by hand", notFound);
