import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('reusable SIA orb has bounded accessible states, safe labels and no external execution',()=>{
 const context={window:{},document:{addEventListener(){}}};vm.runInNewContext(readFileSync('client/features/sia/sia-orb.js','utf8'),context);const orb=context.window.SiaOrb;
 for(const state of ['idle','guiding','working','success','error'])assert.match(orb.markup({state}),new RegExp('data-state="'+state+'"'));assert.match(orb.markup({state:'unsafe',label:'<script>'}),/data-state="idle"/);assert.match(orb.markup({label:'<script>'}),/&lt;script&gt;/);assert.match(orb.control(),/aria-pressed="false"/);
 const css=readFileSync('client/public/sia-orb.css','utf8');assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/animation:none!important/);assert.match(css,/html\[data-sia-motion=paused\] \.sia-orb \*\s*\{\s*animation-play-state:\s*paused;/);assert.match(readFileSync('client/features/workspace/app.js','utf8'),/SiaOrb.control\(\)/);assert.doesNotMatch(readFileSync('client/features/sia/sia-orb.js','utf8'),/getUserMedia|speechSynthesis|fetch\(/);
});
test('motion interaction updates only buttons and never rewrites the document root',()=>{
 let click;const button={textContent:'',setAttribute(key,value){this[key]=value;}};const root={dataset:{}};
 const context={window:{},document:{documentElement:root,addEventListener(type,handler){if(type==='click')click=handler;},querySelectorAll(selector){assert.equal(selector,'button[data-sia-native]');return [button];}}};vm.runInNewContext(readFileSync('client/features/sia/sia-orb.js','utf8'),context);
 const event={target:{closest(selector){assert.equal(selector,'button[data-sia-native]');return button;}}};click(event);assert.equal(root.dataset.siaMotion,'paused');assert.equal(button['aria-pressed'],'true');assert.equal(root.textContent,undefined);assert.match(context.window.SiaOrb.control(),/aria-pressed="true"/);click(event);assert.equal(root.dataset.siaMotion,'on');assert.equal(button['aria-pressed'],'false');assert.match(context.window.SiaOrb.control(),/aria-pressed="false"/);
});
test('HeroUI controls and the native fallback share the same pause state', () => {
 const document = {documentElement:{dataset:{}}, addEventListener(){}, querySelectorAll(){return [];}};
 const context = {window:{}, document};
 vm.runInNewContext(readFileSync('client/features/sia/sia-orb.js','utf8'), context);
 const motion = context.window.SiaOrb;
 const observed = [];
 const unsubscribe = motion.subscribe(() => observed.push([motion.isPaused(), motion.motionLabel()]));
 motion.toggle();
 assert.match(motion.control(), /Resume Ummukulsu animation/);
 motion.toggle();
 unsubscribe();
 motion.toggle();
 assert.deepEqual(observed, [[true, 'Resume Ummukulsu animation'], [false, 'Pause Ummukulsu animation']]);
});
