import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const rules = readFileSync(new URL('../public/_redirects', import.meta.url), 'utf8')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => line.split(/\s+/));

for (const prefix of ['/tek/2027', '/en/races/2027']) {
  test(`permanently redirects both old Istrski maraton URLs under ${prefix} to the current profile`, () => {
    const oldPath = `${prefix}/r000007-istrski-maraton-2027`;
    const currentPath = `${prefix}/r000007-luka-koper-13-istrski-maraton/`;

    for (const source of [oldPath, `${oldPath}/`]) {
      assert.deepEqual(rules.filter(([path]) => path === source), [[source, currentPath, '301']]);
    }
    assert.equal(rules.some(([path]) => path === currentPath), false, 'the destination must not redirect again');
  });
}
