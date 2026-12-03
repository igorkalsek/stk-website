import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { renderRaceSocialPreview, socialPreviewFileName } from '../src/render-race-social-preview.mjs';

const photoFile = 'public/images/places/ai/bohinj-ribcev-laz-aerial.webp';
const makeLogo = () => sharp('public/stk-logo.jpeg').resize(105, 70).png().toBuffer();

test('the same inputs give the same JPEG and a date change changes its URL', async () => {
  const logo = await makeLogo();
  const inputs = { photoFile, logo, title: 'Tek štirih srčnih mož', date: '2027-06-06', place: 'Bohinj – Ribčev Laz' };
  const initial = await renderRaceSocialPreview(inputs);
  assert.deepEqual(initial, await renderRaceSocialPreview(inputs));
  assert.match(socialPreviewFileName(initial), /^[a-f0-9]{24}\.jpg$/);
  const updated = await renderRaceSocialPreview({ ...inputs, date: '2027-06-07' });
  assert.notEqual(socialPreviewFileName(initial), socialPreviewFileName(updated));
  assert.notEqual(socialPreviewFileName(initial), socialPreviewFileName(
    await renderRaceSocialPreview({ ...inputs, photoFile: 'public/images/places/ai/izola-aerial.webp' })
  ));
});

test('long titles with carons fit, and a missing asset cannot yield a preview', async () => {
  const logo = await makeLogo();
  const inputs = {
    photoFile, logo, date: '2027-06-06', place: 'Črna na Koroškem',
    title: 'Živahni Čezmejni Športni Tek štirih srčnih mož po razglednih poteh Zgornje Savinjske doline 2027'
  };
  const image = await sharp(await renderRaceSocialPreview(inputs)).metadata();
  assert.equal(image.format, 'jpeg');
  assert.equal(image.width, 1200);
  assert.equal(image.height, 630);
  await assert.rejects(renderRaceSocialPreview({ ...inputs, photoFile: 'public/images/places/ai/missing-preview.webp' }), /missing-preview/);
});
