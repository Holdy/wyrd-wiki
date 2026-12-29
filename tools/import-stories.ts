// Rebuilds the continent folders in docs from the research data in the local-llm-agent project.
//
//   bun tools/import-stories.ts [--source ~/projects/local-llm-agent] [--dry-run]
//   bun tools/import-stories.ts --generate [--dry-run]
//
// Either way, --propose also writes export/<tag>.wwfirehose.csv (at the top of the project, made again each run): a line per
// story page with #coordinates and #tags, or with only #proposed-coordinates and #proposed-tags (tagged "firehose"
// too), in the file for its first tag. See exportLine.
//
// --generate reads no research data: it rebuilds every page from the story .md files already in docs (see
// addDocsStories), leaving the .md files as they are. Neither way ever deletes a .md file: an import also keeps
// (and makes pages for) the stories in docs that the research data didn't produce, and lists them.
//
// Every `<subject>-data-targets/**/*.md` (or `<subject>-targets/`, as weeping-statue is named, or `<subject>-target-data/`, as screaming-skull is) there holding stories is read, filed
// by its file name (see parseName), and written under docs/<continent> as one .md and
// one HTML page per story and an HTML page per place, with the home page and 404.html
// at the top of the site. Each hand-written docs/mirabilia/**/*.md also gets its HTML page, and the 404 page's text
// comes from docs/404.md.
// See "Importing stories" in README.md.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const generateOnly = args.includes("--generate");
const propose = args.includes("--propose");
const sourceArg = args.indexOf("--source");
const sourceRoot =
  sourceArg >= 0 ? args[sourceArg + 1] : path.join(homedir(), "projects", "local-llm-agent");
const siteRoot = path.join(import.meta.dir, "..", "docs");
const outRoot = siteRoot;
const SITE = "https://wyrd.wiki";
const exportRoot = path.join(import.meta.dir, "..", "export");
const STORIES_URL = "/";
// On the home page: the old addresses were /index.html?/<path> (and search engines still have some), so they go to /<path>.
const OLD_ADDRESS_REDIRECT = `if ((location.pathname === "/" || location.pathname === "/index.html") && location.search.charAt(1) === "/")
      location.replace(location.search.slice(1) + location.hash);`;

const CONTINENTS = ["Africa", "Antarctica", "Asia", "Europe", "North_America", "Oceania", "South_America"];

const COUNTRY_CONTINENT: Record<string, string> = {};
function continent(name: string, countries: string) {
  for (const c of countries.split(";")) COUNTRY_CONTINENT[c.trim()] = name;
}
continent("Africa", "Algeria;Angola;Benin;Botswana;Burkina Faso;Burundi;Cameroon;Cape Verde;Central African Republic;Chad;Comoros;Democratic Republic of the Congo;Republic of the Congo;Djibouti;Egypt;Equatorial Guinea;Eritrea;Eswatini;Ethiopia;Gabon;Gambia;Ghana;Guinea;Guinea-Bissau;Ivory Coast;Kenya;Lesotho;Liberia;Libya;Madagascar;Malawi;Mali;Mauritania;Mauritius;Morocco;Mozambique;Namibia;Niger;Nigeria;Rwanda;Sao Tome and Principe;Senegal;Seychelles;Sierra Leone;Somalia;South Africa;South Sudan;Sudan;Tanzania;Togo;Tunisia;Uganda;Zambia;Zimbabwe");
continent("Antarctica", "Antarctica");
continent("Asia", "Afghanistan;Armenia;Azerbaijan;Bahrain;Bangladesh;Bhutan;Brunei;Cambodia;China;Georgia;India;Indonesia;Iran;Iraq;Israel;Japan;Jordan;Kazakhstan;Kuwait;Kyrgyzstan;Laos;Lebanon;Malaysia;Maldives;Mongolia;Myanmar;Nepal;North Korea;Oman;Pakistan;Palestine;Philippines;Qatar;Saudi Arabia;Singapore;South Korea;Sri Lanka;Syria;Taiwan;Tajikistan;Thailand;Timor-Leste;Turkey;Turkmenistan;United Arab Emirates;Uzbekistan;Vietnam;Yemen");
continent("Europe", "Albania;Andorra;Austria;Belarus;Belgium;Bosnia and Herzegovina;Bulgaria;Croatia;Cyprus;Czechia;Denmark;Estonia;Finland;France;Germany;Greece;Hungary;Iceland;Ireland;Italy;Kosovo;Latvia;Liechtenstein;Lithuania;Luxembourg;Malta;Moldova;Monaco;Montenegro;Netherlands;North Macedonia;Norway;Poland;Portugal;Romania;Russia;San Marino;Serbia;Slovakia;Slovenia;Spain;Sweden;Switzerland;Ukraine;Vatican City;United Kingdom;England;Scotland;Wales;Northern Ireland");
continent("North_America", "Antigua and Barbuda;Bahamas;Barbados;Belize;Canada;Costa Rica;Cuba;Dominica;Dominican Republic;El Salvador;Grenada;Guatemala;Haiti;Honduras;Jamaica;Mexico;Nicaragua;Panama;Saint Kitts and Nevis;Saint Lucia;Saint Vincent and the Grenadines;Trinidad and Tobago;United States");
continent("Oceania", "Australia;Fiji;Kiribati;Marshall Islands;Micronesia;Nauru;New Zealand;Palau;Papua New Guinea;Samoa;Solomon Islands;Tonga;Tuvalu;Vanuatu");
continent("South_America", "Argentina;Bolivia;Brazil;Chile;Colombia;Ecuador;Guyana;Paraguay;Peru;Suriname;Uruguay;Venezuela");

// Files named "Region, UK" carry no constituent country, so say which one a region is in.
const UK_REGION_COUNTRY: Record<string, string> = {};
function ukRegions(country: string, regions: string) {
  for (const r of regions.split(";")) UK_REGION_COUNTRY[r.trim().toLowerCase()] = country;
}
ukRegions("England", "City of London;Bedfordshire;Berkshire;Bristol;Buckinghamshire;Cambridgeshire;Cheshire;Cornwall;Cumberland;Cumbria;Derbyshire;Devon;Dorset;Durham;County Durham;East Sussex;Essex;Gloucestershire;Greater London;London;Greater Manchester;Hampshire;Herefordshire;Hertfordshire;Huntingdonshire;Isle of Wight;Kent;Lancashire;Leicestershire;Lincolnshire;Merseyside;Middlesex;Norfolk;Northamptonshire;Northumberland;Nottinghamshire;Oxfordshire;Rutland;Shropshire;Somerset;South Yorkshire;Staffordshire;Suffolk;Surrey;Sussex;Tyne and Wear;Warwickshire;West Midlands;West Sussex;West Yorkshire;Westmorland;Wiltshire;Worcestershire;Yorkshire;North Yorkshire;East Riding of Yorkshire;Isles of Scilly");
ukRegions("Scotland", "Aberdeenshire;Angus;Argyll;Ayrshire;Banffshire;Berwickshire;Bute;Caithness;Clackmannanshire;Dumfriesshire;Dumfries and Galloway;Dunbartonshire;East Lothian;Fife;Inverness-shire;Kincardineshire;Kinross-shire;Kirkcudbrightshire;Lanarkshire;Midlothian;Moray;Nairnshire;Orkney;Peeblesshire;Perthshire;Renfrewshire;Ross and Cromarty;Ross-shire;Roxburghshire;Selkirkshire;Shetland;Stirlingshire;Sutherland;West Lothian;Western Isles;Wigtownshire;Highland;Scottish Borders;Edinburgh;Glasgow;Aberdeen;Dundee");
ukRegions("Wales", "Anglesey;Brecknockshire;Caernarfonshire;Cardiganshire;Carmarthenshire;Denbighshire;Flintshire;Glamorgan;Gwent;Gwynedd;Merionethshire;Monmouthshire;Montgomeryshire;Pembrokeshire;Powys;Radnorshire;Ceredigion;Clwyd;Dyfed;Cardiff;Swansea;Newport");
ukRegions("Northern Ireland", "Antrim;Armagh;Down;Fermanagh;Londonderry;Tyrone;County Antrim;County Armagh;County Down;County Fermanagh;County Londonderry;County Tyrone;Derry");

const LOWER_WORDS = new Set(["and", "of", "the", "on", "upon", "in", "with"]);
function titleCase(text: string): string {
  return text
    .split(" ")
    .map((w, i) => (i > 0 && LOWER_WORDS.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

const COUNTRY_ALIASES: Record<string, string> = { uk: "United Kingdom", usa: "United States", congo: "Republic of the Congo", "cabo verde": "Cape Verde" };
function countryName(raw: string): string {
  return COUNTRY_ALIASES[raw.toLowerCase()] ?? raw;
}

const warnings: string[] = [];
const warn = (msg: string) => warnings.push(msg);

type Filing = { continent: string; country: string; region?: string; place?: string };

// "Afghanistan" is a country; "Alabama, USA" a region; "Acle,norfolk,uk" and
// "Airdrie, Alberta, Canada" are settlements.
function parseName(fileBase: string): Filing | undefined {
  const parts = fileBase.split(",").map((p) => p.trim());
  let country = countryName(parts[parts.length - 1]);
  let region: string | undefined;
  let place: string | undefined;
  if (parts.length >= 2) {
    region = titleCase(parts[parts.length - 2]);
    if (parts.length >= 3) place = parts.slice(0, -2).join(", ");
  }
  if (country.toLowerCase().endsWith(" copy")) return undefined; // stray duplicates of a county file
  if (country === "United Kingdom" && region) {
    const constituent = UK_REGION_COUNTRY[region.toLowerCase()];
    if (!constituent) {
      warn(`${fileBase}: no constituent country known for UK region "${region}"`);
      return undefined;
    }
    country = constituent;
  }
  const cont = COUNTRY_CONTINENT[country];
  if (!cont) {
    warn(`${fileBase}: no continent known for country "${country}"`);
    return undefined;
  }
  return { continent: cont, country, region, place };
}

// File names: spaces become "_"; directory names are the lower-case, hyphenated form (as the page expects).
const fileName = (name: string) => name.replace(/[\/\\?%#:"*<>|]/g, "").replace(/\s+/g, "_");
const dirName = (name: string) => fileName(name).toLowerCase().replace(/_/g, "-");
// Letters that aren't an accent on a plain letter, so normalising doesn't reach them.
const PLAIN_LETTERS: Record<string, string> = { ß: "ss", æ: "ae", œ: "oe", ø: "o", ð: "d", đ: "d", þ: "th", ł: "l", ı: "i" };
const slugify = (text: string) =>
  text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[ßæœøðđþłı]/g, (c) => PLAIN_LETTERS[c])
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const htmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// `name` and `dir` are set for a story read from a .md file in docs: its file name (without .md) and the directory it
// is in, both kept as they are.
type Story = { text: string; title: string; tags: string[]; subject: string; name?: string; dir?: string };

function parseStory(chunk: string, subject: string): Story | undefined {
  const text = chunk.trim();
  const sections: Record<string, string> = {};
  let current = "";
  for (const line of text.split("\n")) {
    const m = line.match(/^#+\s*([a-z-]+)\s*$/i);   // "#summary", or Markdown style "## Summary" (a few stories)
    if (m) {
      current = m[1].toLowerCase();
      sections[current] = "";
    } else if (current) {
      sections[current] += line + "\n";
    }
  }
  // like the page, take the first non-blank line (a record with no later headings has everything under #title)
  const title = sections["title"]?.split("\n").map((l) => l.trim()).find(Boolean);
  if (!title) return undefined;
  const tags = (sections["tags"] ?? "").split(/[,\n]/).map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (!sections["summary"] && !sections["paragraph"]) warn(`"${title}" (${subject}) has no #summary section`);
  return { text, title, tags, subject };
}

async function walk(dir: string, match = /\.md$/): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full, match)));
    else if (match.test(entry.name)) out.push(full);
  }
  return out;
}

// A node in the output tree; `stories` are those filed at that level. A settlement's story files
// sit beside its region's; its directory holds only its index page.
// `slug` is the node's directory name when it was read from docs (otherwise dirName(name)).
type Node = { name: string; dir: string; isPlace: boolean; children: Map<string, Node>; stories: Story[]; slug?: string };
const slugOf = (n: Node) => n.slug ?? dirName(n.name);
const child = (parent: Node, name: string, isPlace = false): Node => {
  const key = name.toLowerCase();
  let node = parent.children.get(key);
  if (!node) {
    node = { name, dir: isPlace ? parent.dir : path.join(parent.dir, dirName(name)), isPlace, children: new Map(), stories: [] };
    parent.children.set(key, node);
  }
  return node;
};

const root: Node = { name: "", dir: outRoot, isPlace: false, children: new Map(), stories: [] };
for (const c of CONTINENTS) child(root, c);

const sourceDirs = generateOnly ? [] : (await readdir(sourceRoot, { withFileTypes: true }))
  .filter((e) => e.isDirectory() && /-target(s|-data)$/.test(e.name))
  .map((e) => e.name)
  .sort();
let storyCount = 0;
for (const sourceDir of sourceDirs) {
  const subject = sourceDir.replace(/(-data)?-targets$|-target-data$/, "");
  for (const file of await walk(path.join(sourceRoot, sourceDir))) {
    const stories = (await readFile(file, "utf8"))
      .split(/^---\s*$/m)
      .map((chunk) => parseStory(chunk, subject))
      .filter((s): s is Story => !!s);
    if (!stories.length) continue;
    const filing = parseName(path.basename(file, ".md"));
    if (!filing) {
      warn(`skipped ${stories.length} stories in ${path.relative(sourceRoot, file)}`);
      continue;
    }
    let node = child(child(root, filing.continent), filing.country);
    if (filing.region) node = child(node, filing.region);
    if (filing.place) node = child(node, filing.place, true);
    node.stories.push(...stories);
    storyCount += stories.length;
  }
}

const isHidden = (s: Story) => s.tags.includes("skip") || s.tags.includes("duplicate") || s.tags.includes("invalid");
// A place is listed by its parent only if it, or something under it, has a story to show.
const hasPage = (n: Node): boolean => n.stories.some((s) => !isHidden(s)) || [...n.children.values()].some(hasPage);
type Link = { title: string; href: string };

const HOME_TAGLINE = "A gazetteer of folklore, filed by place";
const HOME_TEXT = [
  "Here are set down the tales of the land: of wells and hollow hills, of drowned bells and things that walk the old roads at dusk. Each story is filed by the place where it was told, from the whole world down to a single village.",
  "Choose a realm from the list to begin.",
];

// The address of a page: a story has no ".html", a place ends in "/".
const urlOf = (parts: string[]) => STORIES_URL + parts.map(encodeURIComponent).join("/");
const placeTitle = (name: string) => fileName(name).replace(/_/g, " ");
// A paragraph, with *asterisks* as italics (rsc/js/site.js puts them back to draw the page).
const inline = (text: string) => text.split(/\*([^*]+)\*/).map((part, i) => (i % 2 ? `<em>${htmlEscape(part)}</em>` : htmlEscape(part))).join("");
const paragraphs = (text: string) => text.trim().split(/\n\s*\n/).filter(Boolean);
// A list of links, one to a line, at the given indent.
const linkList = (open: string, close: string, links: Link[], at: string) =>
  links.length ? [at + open, ...links.map((l) => `${at}  <li><a href="${htmlEscape(l.href)}">${htmlEscape(l.title)}</a></li>`), at + close].join("\n") : at + open + close;
// The page's main view, one element to a line.
const article = (attrs: string, ...lines: string[]) => [`      <article id="view" class="story" ${attrs}>`, ...lines.filter(Boolean), "      </article>"].join("\n");

// A story's sections, read as the headings fall: any heading line starts a section.
function storySections(text: string): Record<string, string> {
  const sections: Record<string, string> = {};
  let current = "";
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^#+\s*(.*)$/);
    if (m) {
      current = m[1].trim().toLowerCase();
      sections[current] = "";
    } else if (current) {
      sections[current] += line + "\n";
    }
  }
  return sections;
}

// The text of each #paragraph section, in order: a page may have any number, each shown as one paragraph that starts
// with an illuminated letter (storySections keeps only the last section of a name, so they are read here).
function storyParagraphs(text: string): string[] {
  const out: string[] = [];
  let current: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^#+\s*(.*)$/);
    if (m) {
      if (current !== null && current.trim()) out.push(current.trim().replace(/\s+/g, " "));
      current = m[1].trim().toLowerCase() === "paragraph" ? "" : null;
    } else if (current !== null) current += line + "\n";
  }
  if (current !== null && current.trim()) out.push(current.trim().replace(/\s+/g, " "));
  return out;
}

function describe(text: string): string {
  const flat = text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
  if (flat.length <= 155) return flat;
  return flat.slice(0, 155).replace(/\s+\S*$/, "") + "…";
}

// Every page: the content is plain HTML, so it can be read without JavaScript. rsc/js/bootstrap.js, first in the body,
// hides it and adds everything else a page needs (the scripts, the fonts); rsc/js/site.js redraws it, reading it back
// with readPage().
function page(o: { title: string; description: string; url: string; crumbs: Link[]; menu: Link[]; view: string; noindex?: boolean; script?: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${htmlEscape(o.title)}</title>
  <meta name="description" content="${htmlEscape(o.description)}">
${o.noindex ? `  <meta name="robots" content="noindex">` : `  <link rel="canonical" href="${htmlEscape(SITE + o.url)}">`}
  <meta property="og:site_name" content="Wyrd Wiki">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${htmlEscape(o.title)}">
  <meta property="og:description" content="${htmlEscape(o.description)}">
  <meta property="og:url" content="${htmlEscape(SITE + o.url)}">
  <meta property="og:image" content="${SITE}/rsc/og-card.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Wyrd Wiki — a gazetteer of folklore, filed by place">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${htmlEscape(o.title)}">
  <meta name="twitter:description" content="${htmlEscape(o.description)}">
  <meta name="twitter:image" content="${SITE}/rsc/og-card.jpg">
${o.script ? `  <script>\n    ${o.script}\n  </script>\n` : ""}  <link rel="icon" href="/favicon.ico" sizes="48x48">
  <link rel="icon" href="/favicon.png" type="image/png">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="/rsc/site.css">
</head>
<body>
  <script src="/rsc/js/bootstrap.js"></script>
  <div class="layout">
    <aside aria-label="Options at this level">
      <nav class="breadcrumb-panel" aria-label="Breadcrumb">
${linkList(`<ol id="breadcrumb-panel-list">`, "</ol>", o.crumbs, "        ")}
      </nav>
      <div id="tag-image"></div>
${linkList(`<ul class="realms" id="options">`, "</ul>", o.menu, "      ")}
    </aside>
    <main>
${o.view}
    </main>
  </div>
</body>
</html>
`;
}

// --propose: the line for each story page in its first tag's export file (see exportLine), by the page's address.
const exportLines = new Map<string, { tag: string; line: string }>();

// A story's line for the export files: "lat, long title url summary #tag #tag", where url is the story's #reference
// link (or its wyrd.wiki page if #reference isn't a link). It needs #coordinates and #tags, or
// failing both, #proposed-coordinates and #proposed-tags (and is then also tagged "firehose"). Anything else has none.
function exportLine(title: string, url: string, sections: Record<string, string>): { tag: string; line: string } | undefined {
  const tagsOf = (name: string) => (sections[name] ?? "").split(/[,\n]/).map((t) => t.trim().toLowerCase()).filter(Boolean);
  let coords = sections["coordinates"]?.trim(), tags = tagsOf("tags");
  if (!coords && !tags.length) {
    coords = sections["proposed-coordinates"]?.trim();
    tags = tagsOf("proposed-tags");
    if (coords && tags.length) tags.push("firehose");
  }
  if (!coords || !tags.length) return undefined;
  const m = coords.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!m) {
    warn(`"${title}" (${url}) has coordinates that aren't "lat, long": ${coords.split("\n")[0]}`);
    return undefined;
  }
  const summary = (sections["summary"] ?? "").replace(/\s+/g, " ").trim();
  const reference = (sections["reference"] ?? "").trim().split(/\s+/)[0];
  const link = /^https?:\/\//.test(reference) ? reference : SITE + url;
  return { tag: tags[0], line: `${m[1]}, ${m[2]} ${title} ${link} ${summary} ${tags.map((t) => `#${t}`).join(" ")}` };
}

// The foot of a story page, after the story: credit for the source the story was found in first, then
// a jump to the story's pin on the Untamed Earth map under it. Coordinates are #coordinates, falling
// back to #proposed-coordinates (where the story is meant to sit, so the map still centres on it even
// if no pin opens). The source link is #reference (only http/https), named by its domain.
// rsc/js/site.js reads these back (readPage) when it redraws the page, and the source line's
// wording lives there (SOURCE_BEFORE), so it can be changed in that one file with no regeneration;
// the wording here is the no-JavaScript fallback, kept in step.
function storyLinks(sections: Record<string, string>): string {
  const lines: string[] = [];
  const reference = (sections["reference"] ?? "").trim().split(/\s+/)[0];
  if (/^https?:\/\//.test(reference)) {
    let host = "";
    try { host = new URL(reference).hostname.replace(/^www\./, ""); } catch { /* not a usable link */ }
    if (host) lines.push(`          <p class="hint">Source: Read the full story at <a href="${htmlEscape(reference)}">${htmlEscape(host)}</a></p>`);
  }
  for (const name of ["coordinates", "proposed-coordinates"]) {
    const m = (sections[name] ?? "").trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) {
      lines.push(`          <p class="hint"><a href="https://untamed.earth/?l=${m[1]},${m[2]}&amp;z=14&amp;open">See this story on the Untamed Earth map</a></p>`);
      break;
    }
  }
  return lines.length ? ["        <div class=\"story-links\">", ...lines, "        </div>"].join("\n") : "";
}

function storyPage(s: Story, url: string, crumbs: Link[], menu: Link[]): string {
  const sections = storySections(s.text), own = storyParagraphs(s.text);
  if (propose) {
    const line = exportLine(s.title, url, sections);
    if (line) exportLines.set(url, line);
  }
  const block = (name: string, heading: string) =>
    sections[name]?.trim() ? [`        <div class="${name}">`, `          <h2>${heading}</h2>`, ...paragraphs(sections[name]).map((p) => `          <p>${inline(p)}</p>`), "        </div>"].join("\n") : "";
  return page({
    title: `${s.title} — Wyrd Wiki`,
    description: describe(sections["summary"] ?? "") || describe(own.join(" ")) || s.title,
    url, crumbs, menu,
    view: article(`data-page="story" data-tags="${htmlEscape(s.tags.join(", "))}"`, `        <h1>${htmlEscape(s.title)}</h1>`, block("summary", "Summary"), block("details", "Details"),
      own.length ? ["        <div class=\"paragraphs\">", ...own.map((p) => `          <p>${inline(p)}</p>`), "        </div>"].join("\n") : "", storyLinks(sections)),
  });
}

function placePage(title: string, url: string, crumbs: Link[], menu: Link[], tales: Link[], hint: string): string {
  return page({
    title: `${title} — Wyrd Wiki`,
    description: `Folklore of ${title}: a gazetteer of tales, filed by place.`,
    url, crumbs, menu,
    view: article(`data-page="place"`, `        <h1>${htmlEscape(title)}</h1>`, hint && `        <p class="hint">${hint}</p>`,
      tales.length ? `        <h2>Tales of ${htmlEscape(title)}</h2>\n${linkList(`<ul class="realms">`, "</ul>", tales, "        ")}` : ""),
  });
}

const files = new Map<string, string>();
const stats = { storiesFiled: 0, visible: 0, hidden: 0, numbered: 0, places: 0 };
// Addresses for sitemap.xml: the pages worth indexing. Settlement place pages are left out (a heading and
// a list of tales), and so are numbered copies of a tale already listed from the same folder, which would
// otherwise compete with it in search results. Tales are gathered first and chosen between afterwards,
// because the copy to keep is the one with the shortest name, whichever settlement it was filed under.
const sitemapUrls = new Set<string>();
const sitemapTales: { dir: string; title: string; name: string; href: string }[] = [];
// Hidden stories get a .md but no page. They are named last, so they never move a page's address.
const hiddenStories: { story: Story; dir: string; names: Set<string> }[] = [];

// A file name for a story in a directory, numbered if it is taken. `used` also holds the names of the directories there,
// so a story can't take a place's address (GitHub Pages can't tell /norfolk/norwich the story from norwich/ the place).
// Names already taken in each directory by stories read from docs, which keep their own (see `reserved` below).
const reserved = new Map<string, Set<string>>();
function storyName(title: string, used: Set<string>, dir: string): string {
  const base = slugify(title) || "story";
  let name = base;
  for (let n = 2; used.has(name) || reserved.get(dir)?.has(name); n++) name = `${base}-${n}`;
  if (name !== base) stats.numbered++;
  used.add(name);
  return name;
}

// `crumbs` lead to the node's parent; `used` is the file names taken in the directory its stories go in.
function emit(node: Node, urlParts: string[], crumbs: Link[], used: Set<string>) {
  const kids = [...node.children.values()].sort((a, b) => a.name.localeCompare(b.name));
  const own = [...new Map(node.stories.map((s) => [s.text, s])).values()].sort(
    (a, b) => a.title.localeCompare(b.title) || a.subject.localeCompare(b.subject) || (a.name ?? "").localeCompare(b.name ?? "", undefined, { numeric: true }),
  );
  stats.storiesFiled += own.length;

  const here = node.name ? [...urlParts, slugOf(node)] : [];
  const url = node.name ? urlOf(here) + "/" : "/";
  const inHere = node.name ? [...crumbs, { title: placeTitle(node.name), href: url }] : [{ title: "Wyrd Wiki", href: "/" }];
  const names = node.isPlace ? used : new Set(["index", ...kids.map(slugOf)]);
  // A place's stories sit beside its parent's, so their addresses leave out the place.
  const storyDir = node.isPlace ? urlParts : here;
  // a story read from docs keeps its file name and directory (which may be the place's own, for one added by hand)
  const tales = own.filter((s) => !isHidden(s)).map((s) => {
    const name = s.name ?? storyName(s.title, names, node.dir);
    const dir = s.dir ?? node.dir;
    const parts = s.dir ? path.relative(siteRoot, s.dir).split(path.sep) : storyDir;
    return { story: s, name, dir, link: { title: s.title, href: urlOf([...parts, name]) } };
  });
  for (const t of tales) if (!t.story.dir) files.set(path.join(node.dir, `${t.name}.md`), t.story.text + "\n");
  for (const s of own.filter(isHidden)) if (!s.dir) hiddenStories.push({ story: s, dir: node.dir, names });
  const taleLinks = tales.map((t) => t.link);
  for (const t of tales) sitemapTales.push({ dir: t.dir, title: t.story.title.toLowerCase(), name: t.name, href: t.link.href });
  stats.visible += tales.length;
  stats.hidden += own.length - tales.length;

  if (node.isPlace) {
    if (!tales.length) return;
    for (const t of tales) {
      const menu = taleLinks.filter((l) => l !== t.link);
      files.set(path.join(t.dir, `${t.name}.html`), storyPage(t.story, t.link.href, inHere, menu));
    }
    files.set(path.join(node.dir, slugOf(node), "index.html"), placePage(placeTitle(node.name), url, crumbs, taleLinks, [], "Choose a story from the list."));
    stats.places++;
    return;
  }

  // A country or region's own tales are listed in the main area of its page; once one is open they join the menu.
  const listed = (node.name ? kids.filter(hasPage) : kids).map((k) => ({ title: placeTitle(k.name), href: urlOf([...here, slugOf(k)]) + "/" }));
  for (const t of tales) {
    const menu = [...listed, ...taleLinks.filter((l) => l !== t.link)];
    files.set(path.join(t.dir, `${t.name}.html`), storyPage(t.story, t.link.href, inHere, menu));
  }
  if (!node.name) {
    const view = article(`data-page="home"`, "        <h1>Wyrd Wiki</h1>", `        <p class="subtitle">${htmlEscape(HOME_TAGLINE)}</p>`,
      ["        <div class=\"summary\">", ...HOME_TEXT.map((p) => `          <p>${inline(p)}</p>`), "        </div>"].join("\n"));
    sitemapUrls.add(url);
    files.set(path.join(siteRoot, "index.html"), page({ title: "Wyrd Wiki", description: HOME_TAGLINE, url, crumbs: [], menu: listed, view, script: OLD_ADDRESS_REDIRECT }));
    files.set(path.join(siteRoot, "404.html"), page({
      title: `${missing.title} — Wyrd Wiki`, description: describe(missing.hints.join(" ")) || missing.title, url: "/", crumbs: inHere, menu: listed, noindex: true,
      view: article(`data-page="missing"`, `        <h1>${htmlEscape(missing.title)}</h1>`, ...missing.hints.map((h) => `        <p class="hint">${inline(h)}</p>`)),
    }));
  } else if (listed.length || tales.length || CONTINENTS.includes(node.name)) {
    const hint = tales.length ? (listed.length ? "Choose a place from the list, or one of the tales below." : "") : listed.length ? "Choose a place from the list." : "";
    sitemapUrls.add(url);
    files.set(path.join(node.dir, "index.html"), placePage(placeTitle(node.name), url, crumbs, listed, taleLinks, hint));
    stats.places++;
  }
  for (const k of kids) emit(k, here, inHere, names);
}
// The 404 page's text is written by hand, in docs/404.md: its #title, and an optional #summary shown under it (paragraphs
// separated by a blank line).
const missing = await (async () => {
  const text = await readFile(path.join(siteRoot, "404.md"), "utf8").catch(() => "");
  const sections = storySections(text), title = sections["title"]?.split("\n").map((l) => l.trim()).find(Boolean);
  if (!title) warn("docs/404.md has no #title: the 404 page says \"Nothing found here\"");
  return { title: title || "Nothing found here", hints: paragraphs(sections["summary"] ?? "").map((p) => p.trim().replace(/\s+/g, " ")) };
})();

// The stories already in docs, filed by the folders they are in. A settlement's stories sit in its region's folder,
// so which settlement each belongs to is read from the settlement's page (its menu lists them); a story put in the
// settlement's own folder by hand belongs to it too. Only the files `keep` accepts are added; their paths are returned.
type Step = { name: string; slug: string; isPlace: boolean; dir: string };
async function addDocsStories(keep: (file: string) => boolean): Promise<string[]> {
  const added: string[] = [];
  const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const placeOf = new Map<string, Step[]>();      // a story .md in a region's folder -> the path to its settlement
  // the tree node for a path, made if need be (matched on directory name, so a differently written name can't double it)
  const nodeAt = (steps: Step[]) => {
    let node = root;
    for (const st of steps) {
      let next = [...node.children.values()].find((k) => slugOf(k) === st.slug);
      if (!next) next = child(node, st.name, st.isPlace);
      next.slug = st.slug;
      if (!st.isPlace) next.dir = st.dir;
      node = next;
    }
    return node;
  };
  // depth: 1 continent, 2 country, 3 region, 4 settlement
  async function visit(dir: string, steps: Step[], depth: number) {
    const entries = (await readdir(dir, { withFileTypes: true }).catch(() => [])).sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries.filter((e) => e.isDirectory())) {
      const full = path.join(dir, e.name);
      const html = await readFile(path.join(full, "index.html"), "utf8").catch(() => "");
      const h1 = html.match(/<h1>([^<]*)<\/h1>/);
      const isPlace = depth === 3;
      const step: Step = { name: h1 ? unescape(h1[1]) : titleCase(e.name.replace(/-/g, " ")), slug: e.name, isPlace, dir: isPlace ? dir : full };
      if (isPlace) {
        const menu = html.match(/<ul class="realms" id="options">([\s\S]*?)<\/ul>/);
        for (const m of (menu?.[1] ?? "").matchAll(/href="([^"]+)"/g)) {
          const parts = unescape(m[1]).split("/").filter(Boolean).map(decodeURIComponent);
          placeOf.set(path.join(siteRoot, ...parts) + ".md", [...steps, step]);
        }
      }
      await visit(full, [...steps, step], depth + 1);
    }
    for (const e of entries.filter((e) => e.isFile() && e.name.endsWith(".md") && !e.name.includes(".duplicate"))) {
      const file = path.join(dir, e.name);
      if (!keep(file)) continue;
      const story = parseStory(await readFile(file, "utf8"), "docs");
      if (!story) { warn(`${path.relative(siteRoot, file)} has no #title`); continue; }
      story.name = e.name.replace(/\.md$/, "");
      story.dir = dir;
      nodeAt(placeOf.get(file) ?? steps).stories.push(story);
      added.push(file);
    }
  }
  for (const c of CONTINENTS) {
    const slug = dirName(c);
    await visit(path.join(siteRoot, slug), [{ name: c, slug, isPlace: false, dir: path.join(siteRoot, slug) }], 1);
  }
  return added;
}

// Stories in docs that the research data doesn't produce (added by hand, or gone from the source) are kept as they are.
// An import first works out which .md files it writes, then adds every other story file in docs.
let kept: string[];
if (generateOnly) kept = await addDocsStories(() => true);
else {
  emit(root, [], [], new Set());
  for (const { story, dir, names } of hiddenStories) files.set(path.join(dir, `${storyName(story.title, names, dir)}.md`), story.text + "\n");
  const produced = new Set([...files.keys()].filter((f) => f.endsWith(".md")));
  files.clear();
  sitemapUrls.clear();
  sitemapTales.length = 0;
  exportLines.clear();
  hiddenStories.length = 0;
  Object.assign(stats, { storiesFiled: 0, visible: 0, hidden: 0, numbered: 0, places: 0 });
  kept = await addDocsStories((f) => !produced.has(f));
}
// their names are taken, so no other story is given one of them
const reserve = (n: Node) => {
  for (const s of n.stories) if (s.name && s.dir) {
    if (!reserved.has(s.dir)) reserved.set(s.dir, new Set());
    reserved.get(s.dir)!.add(s.name);
  }
  n.children.forEach(reserve);
};
reserve(root);
emit(root, [], [], new Set());
for (const { story, dir, names } of hiddenStories) files.set(path.join(dir, `${storyName(story.title, names, dir)}.md`), story.text + "\n");

// Files with ".duplicate" in their name (copies such as foo.duplicate2.md) are skipped here and among the stories.
// Every other .md in docs is written by hand (the mirabilia, and pages such as docs/alphabet.md): each makes the page
// beside it. Not the continent folders (filed above), rsc (the site's own files) or 404.md (the 404 page's text).
const handWritten = new Set([...CONTINENTS.map(dirName), "rsc"]);
const mirabilia = (await Promise.all((await readdir(siteRoot, { withFileTypes: true })).map((e) =>
  e.isDirectory() ? (handWritten.has(e.name) ? [] : walk(path.join(siteRoot, e.name), /\.md$/).catch(() => []))
  : e.name.endsWith(".md") && e.name !== "404.md" ? [path.join(siteRoot, e.name)] : []))).flat()
  .filter((f) => !path.basename(f).includes(".duplicate")).sort();
const entries: { file: string; parts: string[]; story: Story }[] = [];
for (const file of mirabilia) {
  const story = parseStory(await readFile(file, "utf8"), "mirabilia");
  if (story) entries.push({ file, parts: path.relative(siteRoot, file).replace(/\.md$/, "").split(path.sep), story });
  else warn(`${path.relative(siteRoot, file)} has no #title`);
}
for (const { file, parts, story } of entries) {
  const folders = parts.slice(0, -1);
  const crumbs = [{ title: "Wyrd Wiki", href: "/" }, ...folders.map((f, i) => ({ title: titleCase(f.replace(/-/g, " ")), href: urlOf(folders.slice(0, i + 1)) + "/" }))];
  const menu = entries.filter((e) => e.file !== file && path.dirname(e.file) === path.dirname(file)).map((e) => ({ title: e.story.title, href: urlOf(e.parts) }));
  sitemapUrls.add(urlOf(parts));
  files.set(file.replace(/\.md$/, ".html"), storyPage(story, urlOf(parts), crumbs, menu));
}

// robots.txt and sitemap.xml, generated with the pages so they stay in step with them. A hand-written
// sitemap would go stale as tales are added, and .xml files in the continent folders that a run didn't
// make are removed below. Nothing is kept out of robots.txt: the sitemap simply doesn't list the
// settlement pages and numbered copies, which stay reachable by following links.
const taleToList = new Map<string, (typeof sitemapTales)[number]>();
for (const t of sitemapTales) {
  const key = JSON.stringify([t.dir, t.title]);
  const kept = taleToList.get(key);
  if (!kept || t.name.length < kept.name.length) taleToList.set(key, t);
}
for (const t of taleToList.values()) sitemapUrls.add(t.href);
files.set(path.join(siteRoot, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  [...sitemapUrls].sort().map((u) => `  <url><loc>${htmlEscape(SITE + u)}</loc></url>`).join("\n") +
  `\n</urlset>\n`);
files.set(path.join(siteRoot, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

// Report and write.
// only the continent folders: the rest of docs is not generated
const existing = (await Promise.all(CONTINENTS.map((c) => walk(path.join(outRoot, dirName(c)), /\.(md|xml|html)$/).catch(() => [])))).flat();
let written = 0;
let changed = 0;
for (const [file, content] of [...files].sort()) {
  const old = existsSync(file) ? await readFile(file, "utf8") : undefined;
  if (old === content) continue;
  changed++;
  if (!dryRun) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
    written++;
  }
}

// Pages are made from the story files, so a page this run didn't make is out of date. Story .md files are never removed.
const orphans = existing.filter((f) => !files.has(f) && !f.endsWith(".md"));
if (!dryRun) for (const f of orphans) await rm(f);
if (generateOnly) console.log(`${kept.length} story files read from docs`);
else {
  console.log(`${storyCount} stories read from ${sourceDirs.length} subjects, ${stats.storiesFiled} filed after removing identical copies`);
  if (kept.length) console.log(`${kept.length} story files in docs kept that the source didn't produce:\n  ${kept.map((f) => path.relative(siteRoot, f)).join("\n  ")}`);
}
console.log(`${stats.visible} story pages, ${stats.hidden} hidden stories with no page, ${stats.numbered} numbered because the name was taken`);
console.log(`${stats.places} place pages`);
console.log(`${sitemapUrls.size} addresses in sitemap.xml`);
console.log(`${files.size} files generated, ${changed} ${dryRun ? "would change" : "written"}`);
if (orphans.length) console.log(`${orphans.length} old files ${dryRun ? "would be removed" : "removed"}`);
// Stories that could be proposed: with #proposed-coordinates and #proposed-tags, but no #coordinates or #tags of
// their own yet. Read as they are now (or, on a dry run, as they would be written).
let couldPropose = 0;
const storyMds = (await Promise.all((await readdir(siteRoot, { withFileTypes: true }))
  .filter((e) => e.isDirectory() && e.name !== "rsc").map((e) => walk(path.join(siteRoot, e.name))))).flat();
for (const file of storyMds) {
  const text = files.get(file) ?? (await readFile(file, "utf8"));
  const sections: Record<string, string> = {};
  let current = "";
  for (const line of text.split("\n")) {
    const m = line.match(/^#+\s*([a-z-]+)\s*$/i);
    if (m) sections[(current = m[1].toLowerCase())] = "";
    else if (current) sections[current] += line;
  }
  const has = (name: string) => !!sections[name]?.trim();
  if (has("title") && has("proposed-coordinates") && has("proposed-tags") && !has("coordinates") && !has("tags")) couldPropose++;
}
console.log(`could-propose: ${couldPropose}`);

// --propose: export/<tag>.wwfirehose.csv for each first tag, its stories' lines sorted. The folder is made again each time.
if (propose) {
  const byTag = new Map<string, string[]>();
  for (const { tag, line } of exportLines.values()) byTag.set(tag, [...(byTag.get(tag) ?? []), line]);
  if (!dryRun) {
    await rm(exportRoot, { recursive: true, force: true });
    await mkdir(exportRoot, { recursive: true });
    for (const [tag, lines] of byTag) await writeFile(path.join(exportRoot, `${tag}.wwfirehose.csv`), lines.sort().join("\n") + "\n");
  }
  const firehose = [...exportLines.values()].filter((e) => e.line.endsWith(" #firehose")).length;
  console.log(`${exportLines.size} stories ${dryRun ? "would be exported" : "exported"} to ${byTag.size} files in ${path.relative(process.cwd(), exportRoot) || exportRoot}/ (${firehose} with firehose)`);
}
if (warnings.length) console.log(`warnings:\n  ${warnings.join("\n  ")}`);
