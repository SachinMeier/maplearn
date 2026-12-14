import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const manifest=JSON.parse(readFileSync(new URL('../assets/maps/africa.manifest.json',import.meta.url)));

test('Africa rivers stay visible and allow country play on desktop and mobile',async({page,isMobile},testInfo)=>{
  if(!isMobile) await page.setViewportSize({width:1440,height:1100});
  await page.emulateMedia({reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/#/africa?microstates=1');
  await expect(page.locator('#progress')).toHaveText('0 / 58');
  await expect(page.locator('[data-river]')).toHaveCount(31);
  await expect(page.locator('[data-canal]')).toHaveCount(28);
  await expect(page.locator('.reference-lake')).toHaveCount(30);
  const checks=await page.evaluate(()=>{
    const water=document.querySelector('.reference-water');
    return {
      pointerEvents:getComputedStyle(water).pointerEvents,
      onTop:!!(document.querySelector('.borders').compareDocumentPosition(water)&Node.DOCUMENT_POSITION_FOLLOWING),
      rivers:[...water.querySelectorAll('[data-river]')].every(p=>getComputedStyle(p).stroke!=='none'&&getComputedStyle(p).fill==='none'&&p.getTotalLength()>10),
    };
  });
  expect(checks).toEqual({pointerEvents:'none',onTop:true,rivers:true});
  if(!isMobile) {
    await page.screenshot({path:testInfo.outputPath('africa-major-rivers.png'),fullPage:true});
  }
  // Focus and click every country's unchanged native target with water visible.
  await page.keyboard.press('Tab');
  const failures=await page.evaluate(countries=>Object.entries(countries).flatMap(([code,c])=>{
    const region=document.querySelector(`[data-country="${code}"]`);
    region.focus();
    const p=new DOMPoint(...c.anchor).matrixTransform(region.ownerSVGElement.getScreenCTM());
    return document.elementFromPoint(p.x,p.y)?.closest('[data-country]')?.dataset.country===code?[]:[code];
  }),manifest.countries);
  expect(failures).toEqual([]);
  await page.locator('[data-country="EG"]').focus();
  const riverHit=await page.locator('[data-river="Nile"]').evaluate(path=>{
    const candidates=[...path.getAttribute('d').matchAll(/[ML]([\d.-]+),([\d.-]+)/g)].map(m=>[+m[1],+m[2]]).filter(p=>p[1]>1030&&p[1]<1060);
    for(const candidate of candidates) {
      const p=new DOMPoint(...candidate).matrixTransform(path.ownerSVGElement.getScreenCTM());
      if(document.elementFromPoint(p.x,p.y)?.closest('[data-country]')?.dataset.country==='EG') return true;
    }
    return false;
  });
  expect(riverHit).toBe(true);
  await page.locator('#country-pill').click();
  await expect(page.locator('#progress')).toHaveText('1 / 58');
  if(!isMobile) {
    await page.goto('/#/africa?microstates=1');
    await expect(page.locator('[data-canal]')).toHaveCount(28);
    // Inspect the actual rendered SVG at a delta-scale camera position.
    await page.locator('#map-surface > svg').evaluate(svg=>svg.setAttribute('viewBox','2098 991.316397 22.5 19.810262'));
    await page.screenshot({path:testInfo.outputPath('africa-nile-delta.png'),fullPage:true});
  }
  expect(errors).toEqual([]);
});
