import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RACE_STORIES, getRaceStories, storySpotifyUrls, formatStoryTime } from '../src/data/race-stories.mjs';

test('pilot binds exactly the seven checked editions; wrong year, row, name or date fails closed', () => {
  assert.deepEqual(RACE_STORIES.map(x => x.edition.row), ['2','36','41','47','8','68','69']);
  for (const story of RACE_STORIES) {
    const e = story.edition;
    assert.deepEqual(getRaceStories(e), [story]);
    for (const mismatch of [{year:'2026'},{row:'99'},{title:'Other race'},{date:'2027-01-01'}])
      assert.deepEqual(getRaceStories({...e,...mismatch}), []);
    assert.ok(story.sourceUrl.startsWith('https://podcasti.si/zagret-za-tek/ep/'));
    assert.ok(story.title.sl && story.title.en && story.summary.sl && story.summary.en && story.show);
  }
  assert.deepEqual(getRaceStories(null), []);
});
test('shared episode 300 has independent chapter offsets; provider URLs contain no user or tracking data', () => {
  const [knap,sneznik,forest,maraton] = RACE_STORIES;
  assert.equal(sneznik.spotifyId,forest.spotifyId);
  assert.deepEqual([knap,sneznik,forest,maraton].map(s=>formatStoryTime(s.startSeconds)),['36:45','26:45','47:05','0:00']);
  const [vipava,soca,jat] = RACE_STORIES.slice(4);
  assert.equal(vipava.spotifyId,soca.spotifyId);
  assert.deepEqual([vipava,soca,jat].map(s=>[s.episode,s.published,s.startSeconds,s.chapter]),[[145,'2023-04-27',0,null],[145,'2023-04-27',0,null],[217,'2024-09-13',0,null]]);
  for(const s of RACE_STORIES){
    const u = storySpotifyUrls(s);
    assert.equal(new URL(u.episode).origin,'https://open.spotify.com');
    assert.equal(new URL(u.embed).searchParams.get('t'),String(s.startSeconds));
    assert.deepEqual([...new URL(u.embed).searchParams.keys()], ['t']);
  }
  assert.throws(()=>storySpotifyUrls({...knap,spotifyId:'javascript:abc'}));
  assert.throws(()=>storySpotifyUrls({...knap,startSeconds:-1}));
  assert.throws(()=>storySpotifyUrls({...knap,startSeconds:99999}));
});
test('both language profiles render stories before the grouped course and before notes; playback is user-initiated', () => {
  for (const [file,lang] of [['src/pages/tek/[year]/[slug].astro','sl'],['src/pages/en/races/[year]/[slug].astro','en']]) {
    const html = readFileSync(file,'utf8');
    const card = html.indexOf('<RaceStories event={event} language="'+lang+'"');
    assert.ok(card >= 0 && card < html.indexOf('<RaceCourse'));
    assert.ok(card < html.indexOf('<RaceProfileNotes'));
  }
  const component = readFileSync('src/components/RaceStories.astro','utf8');
  assert.match(component,/Zgodba teka/);
  assert.match(component,/Podcast ·/);
  assert.match(component,/story\.published\.slice\(0, 4\)/);
  assert.match(component,/Poslušajte zgodbo/);
  assert.match(component,/story\.show/);
  assert.doesNotMatch(component,/Zagret<br/);
  assert.match(component,/data-analytics-link-type="podcast_player_open"/);
  assert.match(component,/data-analytics-link-type="podcast_click"/);
  assert.match(component,/data-stk-event-year/);
  assert.doesNotMatch(component,/<iframe\b/i);
  assert.match(component,/document\.createElement\('iframe'\)/);
  assert.match(component,/player\.replaceChildren\(\)/);
});
