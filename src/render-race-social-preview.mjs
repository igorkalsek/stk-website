import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import opentype from 'opentype.js';
import sharp from 'sharp';

export const SOCIAL_PREVIEW_WIDTH = 1200;
export const SOCIAL_PREVIEW_HEIGHT = 630;
export const SOCIAL_PREVIEW_DIRECTORY = '/images/social-previews/';
const width = SOCIAL_PREVIEW_WIDTH;
const height = SOCIAL_PREVIEW_HEIGHT;
const left = 60;
// Draw the bundled font's outlines so build hosts do not need matching system fonts.
const font = opentype.parse(Uint8Array.from(
  readFileSync(resolve('src/assets/social-preview/BarlowCondensed-Bold.ttf'))
).buffer);

function wrapTitle(words, size, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.getAdvanceWidth(next, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  return [...lines, line];
}

function svgPathData(path) {
  // Format the outline coordinates explicitly, including values near zero.
  return path.commands.map(({ type, x1, y1, x2, y2, x, y }) => {
    const coordinates = [x1, y1, x2, y2, x, y].filter((value) => value !== undefined);
    return `${type}${coordinates.map((value) => value.toFixed(2)).join(' ')}`;
  }).join(' ');
}

function textPaths(value, { x, y, width, height, size, minSize = size, centered = false, fill = '#fff' }) {
  const words = value.normalize('NFC').trim().split(/\s+/u);
  for (let fontSize = size; fontSize >= minSize; fontSize -= 4) {
    const lines = wrapTitle(words, fontSize, width);
    if (lines.some((line) => font.getAdvanceWidth(line, fontSize) > width)) continue;
    const paths = lines.map((line, index) => font.getPath(line, 0, index * fontSize * 0.96, fontSize));
    const boxes = paths.map((path) => path.getBoundingBox());
    const top = Math.min(...boxes.map((box) => box.y1));
    const bottom = Math.max(...boxes.map((box) => box.y2));
    if (bottom - top > height) continue;

    const pathsSvg = paths.map((path, index) => {
      const box = boxes[index];
      const offset = centered ? (width - box.x2 + box.x1) / 2 : 0;
      return `<path d="${svgPathData(path)}" transform="translate(${x + offset - box.x1} 0)"/>`;
    }).join('');
    return `<g fill="${fill}" transform="translate(0 ${y + (height - bottom - top) / 2})">${pathsSvg}</g>`;
  }
  throw new Error('Social preview text does not fit.');
}

const overlay = (text) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs>
    <linearGradient id="shade">
      <stop stop-color="#06232a" stop-opacity=".99"/>
      <stop offset=".37" stop-color="#06232a" stop-opacity=".95"/>
      <stop offset=".55" stop-color="#06232a" stop-opacity=".74"/>
      <stop offset=".87" stop-color="#06232a" stop-opacity=".08"/>
      <stop offset="1" stop-color="#06232a" stop-opacity=".04"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#shade)"/>
  <rect x="60" y="185" width="70" height="6" rx="3" fill="#ffb238"/>
  <rect x="1008" y="559" width="142" height="35" rx="17.5" fill="#06232a" fill-opacity=".92"/>
  ${text}
</svg>`);
const dateFormat = new Intl.DateTimeFormat('sl-SI', {
  day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC'
});

export async function renderRaceSocialPreview({ photoFile, logo, title, date, place }) {
  const overlayWithText = overlay([
    textPaths('Slovenski Tekaški Koledar', { x: 189, y: 55, width: 440, height: 70, size: 31 }),
    textPaths(title, { x: left, y: 213, width: 652, height: 244, size: 100, minSize: 28 }),
    textPaths(dateFormat.format(new Date(`${date}T00:00:00Z`)), {
      x: left, y: 473, width: 460, height: 44, size: 39, fill: '#ffc16a'
    }),
    textPaths(place, { x: left, y: 522, width: 650, height: 58, size: 43, minSize: 23 }),
    textPaths('AI-upodobitev', { x: 1008, y: 559, width: 142, height: 35, size: 22, centered: true })
  ].join(''));

  const composition = sharp(photoFile).autoOrient().resize(width, height, { fit: 'cover' }).composite([
    { input: overlayWithText, left: 0, top: 0 },
    { input: logo, left, top: 55 }
  ]);
  const encode = (quality) => composition.clone().jpeg({ quality, mozjpeg: true }).toBuffer();
  const standard = await encode(92);
  if (standard.length > 200_000) return encode(86);
  if (standard.length < 100_000) {
    const high = await encode(96);
    return high.length <= 200_000 ? high : standard;
  }
  return standard;
}

export const socialPreviewFileName = (jpeg) =>
  `${createHash('sha256').update(jpeg).digest('hex').slice(0, 24)}.jpg`;
