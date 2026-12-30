import type {Page} from '@playwright/test';
/** Older feature regressions explicitly visit the disclosed content, using the same
 * interaction as a runner. The separate smart profile test covers initial visibility. */
export async function openProfileGroup(page:Page,id:string){const group=page.locator(`details#${id}.smart-profile-disclosure`);if(await group.count()&&await group.getAttribute('open')===null){const summary=group.locator(':scope > summary');await summary.focus();await summary.press('Enter');}}
export async function openProfileGroups(page:Page){for(const id of ['smart-register','smart-plan','smart-my','smart-more'])await openProfileGroup(page,id);await page.evaluate(()=>window.scrollTo({top:0,left:0,behavior:"instant"}));}
