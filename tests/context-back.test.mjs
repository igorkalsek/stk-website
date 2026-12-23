import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseContextPage, contextBackLabel } from '../.cache/dist-test/utils-context-back.js';
const origin = 'https://tekaski-koledar.si';
const url = value => new URL(value, origin);
describe('STK contextual Back', () => {
  it('only accepts same-origin public page paths', () => {
    for (const unsafe of ['', '//external.example/', 'https://external.example/en/', '/api/site-event', '/admin/', 'https://tekaski-koledar.si@external.example/en/', '/en/unknown/', '/\\external.example/']) {
      assert.equal(parseContextPage(unsafe, origin), null, unsafe);
    }
    for (const safe of ['/en/find-races/?year=2027&surface=trail', '/en/run-slovenia/alps-soca/', '/moji-teki/?view=planner', '/tek/2027/r000020-k24-ultra-trail/']) {
      assert.equal(parseContextPage(safe, origin)?.href, origin + safe);
    }
  });
  it('uses the true previous page label rather than a fixed Race finder label', () => {
    const race = url('/en/races/2027/r000020-k24-ultra-trail/');
    assert.equal(contextBackLabel(url('/en/run-slovenia/alps-soca/'), race, 'en'), 'Back to Alps & Soča Valley');
    assert.equal(contextBackLabel(url('/en/find-races/?year=2027'), race, 'en'), 'Back to results');
    assert.equal(contextBackLabel(url('/iskalnik-tekov/?year=2027'), race, 'sl'), 'Nazaj na rezultate');
    assert.equal(contextBackLabel(url('/en/'), url('/en/run-slovenia/city-road/'), 'en'), 'Back to Run Slovenia');
    assert.equal(contextBackLabel(url('/moji-teki/?view=planner'), race, 'sl'), 'Nazaj na načrtovalnik');
    assert.equal(contextBackLabel(url('/en/races/2027/r000022-other/'), race, 'en'), 'Back to previous race');
  });
});
