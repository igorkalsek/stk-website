// Manual, one-off asset generator for the four-edition OG pilot. It is not part
// of the website build and adds no dependency to the public site.
// Requires Inkscape + ImageMagick on the workstation running this script.
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PILOT_SOCIAL_PREVIEWS } from '../src/race-social-preview.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputRoot = join(root, 'public');
const logo = readFileSync(join(outputRoot, 'stk-logo.jpeg')).toString('base64');

const escapeXml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
})[char]);

const titleLines = (title) => {
  const breaks = {
    'Kočevsko Outdoor Festival 2027': ['Kočevsko Outdoor', 'Festival 2027'],
    'Mali kraški maraton 2027': ['Mali kraški', 'maraton 2027']
  };
  return breaks[title] ?? [title];
};

function renderSvg(entry) {
  const lines = titleLines(entry.rawTitle);
  const titleY = lines.length === 1 ? 291 : 257;
  const title = lines.map((line, index) =>
    `<text x="72" y="${titleY + index * 81}" class="race-title">${escapeXml(line)}</text>`
  ).join('\n');
  const date = entry.date.split('-').reverse().join('. ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="deep" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#073F49"/>
      <stop offset="1" stop-color="#062F3B"/>
    </linearGradient>
    <style>
      text { font-family: 'DejaVu Sans', sans-serif; }
      .brand { font-size: 19px; font-weight: 700; letter-spacing: 2px; fill: #DCE7E3; }
      .race-title { font-size: 60px; font-weight: 700; fill: #FFFFFF; letter-spacing: -1.6px; }
      .date { font-size: 29px; font-weight: 700; fill: #063943; }
      .place { font-size: 34px; font-weight: 500; fill: #FFFFFF; }
      .website { font-size: 21px; font-weight: 600; fill: #B9D2D1; letter-spacing: 0.3px; }
    </style>
  </defs>
  <rect width="1200" height="630" fill="url(#deep)"/>
  <path d="M0 0 H820 V630 H0 Z" fill="url(#deep)"/>
  <circle cx="713" cy="-48" r="250" fill="#16535B" opacity="0.39"/>
  <circle cx="805" cy="560" r="190" fill="#10505C" opacity="0.28"/>
  <path d="M826 0 H1200 V630 H826 Z" fill="#F4F7F1"/>
  <rect x="826" y="0" width="9" height="630" fill="#FFA319"/>
  <rect x="72" y="77" width="34" height="9" rx="4.5" fill="#FFA319"/>
  <text x="121" y="88" class="brand">SLOVENSKI TEKAŠKI KOLEDAR</text>
  <rect x="72" y="153" width="580" height="1" fill="#356772" opacity="0.72"/>
  ${title}
  <rect x="72" y="402" width="252" height="70" rx="14" fill="#FFA319"/>
  <text x="93" y="448" class="date">${escapeXml(date)}</text>
  <circle cx="84" cy="524" r="11" fill="none" stroke="#FFA319" stroke-width="4"/>
  <circle cx="84" cy="524" r="3" fill="#FFA319"/>
  <path d="M84 538 l-7 -8 h14 Z" fill="#FFA319"/>
  <text x="111" y="536" class="place">${escapeXml(entry.place)}</text>
  <text x="72" y="598" class="website">tekaski-koledar.si</text>
  <rect x="866" y="174" width="294" height="228" rx="22" fill="#FFFFFF" stroke="#E3E9E3" stroke-width="2"/>
  <image x="879" y="186" width="268" height="204" preserveAspectRatio="xMidYMid meet" href="data:image/jpeg;base64,${logo}"/>
  <text x="1013" y="459" text-anchor="middle" style="font-size:35px;font-weight:800;fill:#063F49;letter-spacing:6px;">STK</text>
  <path d="M948 484 H1081" stroke="#FFA319" stroke-width="5" stroke-linecap="round"/>
  <text x="1013" y="525" text-anchor="middle" style="font-size:15px;font-weight:700;fill:#497179;letter-spacing:1px;">TEKI V SLOVENIJI</text>
  </svg>`;
}

const tempDir = mkdtempSync(join(tmpdir(), 'stk-social-pilot-'));
try {
  for (const entry of PILOT_SOCIAL_PREVIEWS) {
    const file = join(outputRoot, entry.imagePath.slice(1));
    const svg = join(tempDir, 'preview.svg');
    const png = join(tempDir, 'preview.png');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(svg, renderSvg(entry), 'utf8');
    execFileSync('inkscape', [svg, '--export-filename', png], { stdio: 'pipe' });
    execFileSync('magick', [png, '-strip', '-sampling-factor', '4:2:0', '-quality', '87', file], { stdio: 'pipe' });
    process.stdout.write(`${entry.year} row ${entry.row}: ${file}\n`);
  }
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
