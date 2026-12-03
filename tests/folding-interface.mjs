import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const base=process.env.TEST_URL||'http://127.0.0.1:8775';
const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 await page.goto(base,{waitUntil:'networkidle'});
 assert.equal(await page.getByRole('button',{name:'Together',exact:true}).count(),1,'Public navigation names the views, not A/B testing');
 const people=page.frameLocator('#people iframe'), ingredients=page.frameLocator('#ingredients iframe');
 await people.locator('.card').first().waitFor();await ingredients.locator('.tile').first().waitFor();
 assert.equal(await people.locator('.card').count(),21);assert.equal(await ingredients.locator('.tile').count(),41);
 await people.locator('.card').nth(7).click();
 await ingredients.locator('#people-search').fill('Perlin');
 const visible=await ingredients.locator('.tile:visible').count();assert.ok(visible>0&&visible<41);
 await ingredients.locator('body').evaluate(()=>window.scrollTo(0,600));
 const scrollBefore=await ingredients.locator('body').evaluate(()=>window.scrollY);
 const peopleFrame=page.frame({url:/notes\/living/});
 const ingredientsFrame=page.frame({url:/notes\/ingredients/});
 assert.ok(peopleFrame && ingredientsFrame,'Both child iframes must exist');
 await peopleFrame.evaluate(()=>{document.__foldDocSentinel='people-doc-v1';});
 await ingredientsFrame.evaluate(()=>{document.__foldDocSentinel='ingredients-doc-v1';});

 await page.getByRole('button',{name:'People',exact:true}).click();
 await page.waitForFunction(()=>document.getElementById('ingredients')?.getBoundingClientRect().width===44);
 assert.equal(await page.locator('#ingredients .page-content').getAttribute('inert'),'');
 assert.equal(await page.locator('#ingredients').evaluate(e=>e.getBoundingClientRect().width),44);
 assert.equal(await people.locator('#detail').evaluate(e=>e.open),false,'Touching the shell outside a detail dismisses it');
 assert.equal(await peopleFrame.evaluate(()=>document.__foldDocSentinel),'people-doc-v1','Folding must preserve People Document identity');
 assert.equal(await ingredientsFrame.evaluate(()=>document.__foldDocSentinel),'ingredients-doc-v1','Folding must preserve Ingredients Document identity');

 await page.getByRole('button',{name:'Unfold Ingredients',exact:true}).click();
 await page.waitForFunction(()=>document.getElementById('ingredients')?.getBoundingClientRect().width>200&&!document.querySelector('#ingredients .page-content')?.hasAttribute('inert'));
 assert.equal(await ingredients.locator('#people-search').inputValue(),'Perlin');
 assert.equal(await ingredients.locator('body').evaluate(()=>window.scrollY),scrollBefore,'Folding and unfolding preserves the scroll position');
 assert.equal(await ingredients.locator('.tile:visible').count(),visible);
 assert.equal(await ingredientsFrame.evaluate(()=>document.__foldDocSentinel),'ingredients-doc-v1','Unfolding must preserve Ingredients Document identity');

 await page.getByRole('button',{name:'Ingredients',exact:true}).click();
 await page.waitForFunction(()=>document.getElementById('people')?.getBoundingClientRect().width===44);
 assert.equal(await page.locator('#people .page-content').getAttribute('inert'),'');
 assert.equal(await peopleFrame.evaluate(()=>document.__foldDocSentinel),'people-doc-v1');

 await page.getByRole('button',{name:'Together',exact:true}).focus();await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.getElementById('people')?.getBoundingClientRect().width>200&&!document.querySelector('#people .page-content')?.hasAttribute('inert'));
 assert.equal(await people.locator('#detail').evaluate(e=>e.open),false,'Touching the shell outside a detail dismisses it');
 assert.equal(await peopleFrame.evaluate(()=>document.__foldDocSentinel),'people-doc-v1','Returning Together must preserve People Document without reload');
 assert.equal(await ingredientsFrame.evaluate(()=>document.__foldDocSentinel),'ingredients-doc-v1','Returning Together must preserve Ingredients Document without reload');

 // Meta-check: verify our Document sentinel reliably detects an actual iframe reload.
 const detectFrame=await page.frame({url:/notes\/living/});
 await Promise.all([detectFrame.waitForNavigation(),detectFrame.evaluate(()=>location.reload())]);
 assert.notEqual(await detectFrame.evaluate(()=>document.__foldDocSentinel),'people-doc-v1','Real reload must clear Document sentinel');

 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await page.locator('.book').evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
 await page.setViewportSize({width:320,height:740});
 for(const name of ['People','Ingredients']){
  await page.getByRole('button',{name,exact:true}).click();
  const foldedSel=name==='People'?'#ingredients .page-content':'#people .page-content';
  await page.waitForFunction((s)=>document.querySelector(s)?.hasAttribute('inert'),foldedSel);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No phone overflow');
 }
 await page.setViewportSize({width:1440,height:1000});
 for(const route of ['/notes/ingredients/','/notes/ingredients/compare.html']){
  await page.goto(base+route,{waitUntil:'load'});await page.getByRole('button',{name:'Together',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Together',exact:true}).count(),1);
 }
 assert.deepEqual(errors,[]);console.log('PASS: folding preserves both frames and filters, dismisses details on outside touch; keyboard, narrow screens, reduced motion and legacy links work.');
}finally{await browser.close()}
