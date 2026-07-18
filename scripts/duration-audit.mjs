// Audit each curated video's duration by scraping "lengthSeconds" from the
// watch page. Prints key, seconds, PASS/FAIL against the <45s gate.
//   node scripts/duration-audit.mjs [maxSeconds=45]
import { CURATED } from "./curated-videos.data.mjs";
import { execFileSync } from "node:child_process";

const MAX = Number(process.argv[2] || 45);
const idOf = (u) => { const m = u.match(/[?&]v=([^&]+)|youtu\.be\/([^?]+)|\/(embed|shorts)\/([^?]+)/); return m ? (m[1] || m[2] || m[4]) : null; };

function seconds(id) {
  try {
    const html = execFileSync("curl", ["-s", `https://www.youtube.com/watch?v=${id}`], { encoding: "utf8", maxBuffer: 20 * 1024 * 1024, timeout: 25000 });
    const m = html.match(/"lengthSeconds":"(\d+)"/);
    return m ? Number(m[1]) : null;
  } catch { return null; }
}

const pass = [], fail = [];
for (const [key, v] of Object.entries(CURATED)) {
  const id = idOf(v.url);
  const s = seconds(id);
  const ok = s != null && s <= MAX;
  (ok ? pass : fail).push({ key, id, s, channel: v.channel });
  process.stdout.write(ok ? "✓" : "✗");
}
process.stdout.write("\n\n");
console.log(`PASS (<=${MAX}s): ${pass.length}`);
for (const p of pass.sort((a,b)=>a.s-b.s)) console.log(`  ✓ ${p.key.padEnd(24)} ${String(p.s).padStart(4)}s  ${p.channel}`);
console.log(`\nFAIL (>${MAX}s or unknown): ${fail.length}`);
for (const f of fail.sort((a,b)=>(b.s||9999)-(a.s||9999))) console.log(`  ✗ ${f.key.padEnd(24)} ${String(f.s ?? "?").padStart(4)}s  ${f.channel}`);
console.log(`\nFAIL keys: ${fail.map(f=>f.key).join(",")}`);
