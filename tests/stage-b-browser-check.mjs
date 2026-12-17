import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const out = '/tmp/opencode/diphas-stage-b-browser.png';
const profile = '/tmp/opencode/ff-diphas-stage-b-check';
fs.mkdirSync(profile, { recursive: true });
execFileSync('firefox', ['--headless','--profile',profile,'--screenshot',out,'--window-size=1440,1000','http://127.0.0.1:8099/index.html#dashboard'], { stdio:'ignore', timeout: 30000 });
const stat = fs.statSync(out);
if (stat.size < 10000) throw new Error(`Screenshot unexpectedly small: ${stat.size}`);
console.log(JSON.stringify({status:'PASS', screenshot:out, bytes:stat.size, note:'Headless Firefox rendered the Stage B dashboard without crashing. Visual pixel inspection was not performed by this environment.'}, null, 2));
