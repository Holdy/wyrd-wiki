// Adds a #proposed-tags section to every story .md file in docs that has no tags yet.
//
//   bun tools/propose-tags.ts [--dry-run] [--watch]
//
// A story is a .md file with a #title section in a folder under docs (not rsc). It is skipped if it already has a #tags section with at least one
// tag in it, or a #proposed-tags section (even an empty one). Sections are read as import-stories.ts reads them.
//
// Tags come from tools/tag-implications.txt, one mapping per line:
//
//   ghost => haunting
//   white lady => ghost, white-lady
//   phantom* => ghost
//
// Every tag on the right must be in VALID_TAGS below, or the script stops before reading any story.
// "word => todo" is the exception: a story it matches is left as it is (no #proposed-tags) and the script goes on.
// The word (or phrase) on the left is matched case-insensitively as a whole word; a trailing * matches any ending
// (so "phantom*" also matches "phantoms"). The tags on the right are comma separated. Blank lines and lines starting
// with # are ignored.
//
// The title is searched first, then the summary, then the details; within each, mappings are tried in the order they
// appear in the file, and the first one that matches gives the proposed tags.
//
// A story no mapping matches is left as it is. At the end, the last such story's title, summary and details are
// printed (and the exit code is 1), so a mapping can be added and the script run again.
//
// With --watch it runs, then runs again (clearing the screen first) each time tag-implications.txt is saved, until
// stopped with Ctrl-C.
import { watch } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const docsRoot = path.join(import.meta.dir, "..", "docs");
const implicationsFile = path.join(import.meta.dir, "tag-implications.txt");

if (args.includes("--watch")) {
  // Each run is a fresh copy of this script without --watch. The folder is watched rather than the file, since
  // editors often save by replacing the file.
  const childArgs = [process.execPath, import.meta.path, ...args.filter((a) => a !== "--watch")];
  let child: ReturnType<typeof Bun.spawn> | undefined;
  let timer: Timer | undefined;
  const run = () => {
    child?.kill();
    process.stdout.write("\x1b[2J\x1b[3J\x1b[H");
    child = Bun.spawn(childArgs, { stdout: "inherit", stderr: "inherit" });
    child.exited.then(() => console.log(`\nWatching ${implicationsFile} (Ctrl-C to stop)`));
  };
  watch(path.dirname(implicationsFile), (_event, name) => {
    if (name !== path.basename(implicationsFile)) return;
    clearTimeout(timer);
    timer = setTimeout(run, 200); // one run per save, however many events it makes
  });
  run();
  await new Promise(() => {}); // keep watching
}

// The valid tags: the keys of curioordinates.github.io/src/metadata.json (copied 2026-11-24). A mapping to any
// other tag stops the script before it reads a story.
const VALID_TAGS = new Set(`
  abduction accused amphitheatre amphitheatre-site ancient-road ancient-tree apotropaic aqueduct arthurian
  balancing-rock barrow battle beehive-tomb big-cat black-eyed blowhole bullaun burial cairn canine cartoquirk
  cave celtic-cross chambered-cairn changeling clootie-tree coffin-rest crater crossroads-burial cup-and-ring
  curse cyclopean dark-sky demon devil devils-bridge dolmen dragon e-book earthworks egyptian-sarcophagus erratic
  event exhibit fairy fairy-tree fluke folk-song folklore folklore-cat folklore-fox folklore-giant
  folklore-humanoid folklore-serpent folklore-swine folklore-vampire folly fortlet fossil gallows general
  geo-glyph geofold ghost-horse ghost-light ghost-photo ghost-ship ghost-sign ghost-train ghost-walk giants-grave
  grave gravity-hill grid haunted-road haunted-stay haunting headless-rider henge high-strangeness hill-fort
  hoard hogback-grave holy-well hominid hum i-spy lazy-code legend lithiatric-mark lost-mine lost-treasure
  manmade-cave marian-apparition medicine-wheel memento-mori merfolk milestone mortsafe mothman motte-and-bailey
  mummified-person mystery myth-swine myth-touch name name-dragon named-ghost national-trust nuraghe
  occult-market occult-shop ossuary pagan petroglyph petrosomatoglyph plague-pit plague-stone podcast
  podcast-episode point-zero possession practitioner prediction public-bookcase redwood research-org revenant
  rock-cut-tomb ruined-castle ruined-church runestone sacred-landscape sacred-stone sacred-tree sacrificial-altar
  sacrificial-stone saint sanctuary-stone scratch-dial screaming-skull sea-monster settlement sheela-na-gig
  ship-burial simulacrum site spiritborne standing-stone statue stone-circle stopped-clock stronghold sub-street
  sunken-settlement sunken-treasure temple the-drop thin-place timeslip tower tradition troll tunnel ufo
  uncontacted unique unmarked-door urban-legend vile-vortex vitrified-fort volcanic-columns vortex wayside-cross
  webcam weeping-statue weird wishing witch witch-hunt-memorial witch-hunt-memorial-plaque wizard world-heritage
`.trim().split(/\s+/));

const TODO = "todo";

type Mapping = { word: string; pattern: RegExp; tags: string[]; line: number };

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function readMappings(): Promise<Mapping[]> {
  const text = await readFile(implicationsFile, "utf8");
  const mappings: Mapping[] = [];
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const m = line.match(/^(.+?)\s*=>\s*(.+)$/);
    if (!m) fail(`${implicationsFile}:${i + 1}: expected "word => tag", got "${line}"`);
    const word = m[1].trim();
    const tags = m[2].split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (!tags.length) fail(`${implicationsFile}:${i + 1}: no tags given for "${word}"`);
    if (tags.includes(TODO) && tags.length > 1) fail(`${implicationsFile}:${i + 1}: "todo" must be the only tag`);
    const invalid = tags.filter((t) => t !== TODO && !VALID_TAGS.has(t));
    if (invalid.length) fail(`${implicationsFile}:${i + 1}: not a valid tag: ${invalid.join(", ")}`);
    const wildcard = word.endsWith("*");
    const stem = escapeRegExp(wildcard ? word.slice(0, -1) : word).replace(/\s+/g, "\\s+");
    // \p{L}/\p{N} boundaries rather than \b, so accented letters count as part of a word
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${stem}${wildcard ? "" : "(?![\\p{L}\\p{N}])"}`, "iu");
    mappings.push({ word, pattern, tags, line: i + 1 });
  });
  return mappings;
}

function parseSections(text: string): Record<string, string> {
  const sections: Record<string, string> = {};
  let current = "";
  for (const line of text.split("\n")) {
    const m = line.match(/^#+\s*([a-z-]+)\s*$/i);
    if (m) {
      current = m[1].toLowerCase();
      sections[current] = "";
    } else if (current) {
      sections[current] += line + "\n";
    }
  }
  return sections;
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

const mappings = await readMappings();
let added = 0;
let skipped = 0;

// Stories are in the subfolders of docs (the continents and mirabilia); the .md files at the top (404.md,
// alphabet.md) are pages, and rsc holds the site's own files.
const storyFiles = (await walk(docsRoot)).filter((f) => {
  const rel = path.relative(docsRoot, f);
  return rel.includes(path.sep) && !rel.startsWith("rsc" + path.sep);
});

// The stories with no tags of their own, found first so the progress line can give the total. Those already given
// proposed tags stay in the count (they come before the rest in a run), so the progress line doesn't go back as
// they are written.
const untagged: { file: string; text: string; sections: Record<string, string> }[] = [];
for (const file of storyFiles) {
  const text = await readFile(file, "utf8");
  const sections = parseSections(text);
  if (!sections["title"]?.trim()) continue; // not a story
  if ((sections["tags"] ?? "").split(/[,\n]/).some((t) => t.trim())) continue;
  untagged.push({ file, text, sections });
}

const unmatched: { i: number; file: string; fields: Record<string, string> }[] = [];

for (const [i, { file, text, sections }] of untagged.entries()) {
  if ("proposed-tags" in sections) continue;
  const fields = { title: sections["title"] ?? "", summary: sections["summary"] ?? "", details: sections["details"] ?? "" };
  let found: Mapping | undefined;
  for (const value of Object.values(fields)) {
    found = mappings.find((m) => m.pattern.test(value));
    if (found) break;
  }

  if (!found) {
    unmatched.push({ i, file, fields });
    continue;
  }

  if (found.tags[0] === TODO) {
    skipped++;
    console.log(`${path.relative(docsRoot, file)}: skipped  ("${found.word}" => todo, line ${found.line})`);
    continue;
  }

  // match the file's own spacing: a blank line between sections if it uses them
  const sep = /\n\s*\n#/.test(text) ? "\n\n" : "\n";
  const updated = text.replace(/\s*$/, "") + `${sep}#proposed-tags\n${found.tags.join(", ")}\n`;
  if (!dryRun) await writeFile(file, updated);
  added++;
  console.log(`${path.relative(docsRoot, file)}: ${found.tags.join(", ")}  ("${found.word}", line ${found.line})`);
}

console.log(`\n${added} file(s) given proposed tags, ${skipped} skipped, ${unmatched.length} not matched${dryRun ? " (dry run, nothing written)" : ""}.`);

// Show the last story no mapping matched, for a mapping to be added.
const last = unmatched.at(-1);
if (last) {
  console.log(`\n${last.i + 1}/${untagged.length}  No tag mapping matches ${path.relative(process.cwd(), last.file)}\n`);
  for (const [name, value] of Object.entries(last.fields)) console.log(`#${name}\n${value.trim() || "(empty)"}\n`);
  console.log(`Add a mapping to ${implicationsFile}`);
  process.exit(1);
}
