(function () {
'use strict';
// Existing endpoint is deliberately retained. This launcher never writes server data.
var API = 'data/files.php';
var RESCAN_MS = 10000;
var FALLBACK_PAGES = [];
var PREVIEW_PAGES = null;
var $ = function(id) { return document.getElementById(id); };
var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
var images = ['data/images/jarvis-server-citadel.webp','data/images/jarvis-floating-world.webp','data/images/jarvis-neon-city.webp'];
var palettes = [ ['#9ce8ef','#203c51'], ['#d6afff','#3e2b57'], ['#ffc798','#57352d'], ['#8de1be','#25493c'], ['#eda6d2','#4c2d4e'] ];
var all = [], filtered = [], selected = 0, view = 'spiral', busy = false, hasLoaded = false, lastSource = '', lastDiagnostics = '';
var nodes = new Map(), removeTimers = new Map(), autoTimer = 0, motion = !motionQuery.matches, autoRotate = !motionQuery.matches, hovering = false, stageFocused = false;
var activeBackdrop = 'A', backdropVersion = 0, lastImage = '', startPointer = null, suppressClickUntil = 0, favorites = new Set();
function storageGet(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }
function storageSet(key,value) { try { localStorage.setItem(key,value); } catch (_) {} }
try { var stored = JSON.parse(storageGet('jarvis-orbit-favorites') || '[]'); if (Array.isArray(stored)) favorites = new Set(stored.filter(function(x){return typeof x==='string';})); } catch (_) {}
if (storageGet('jarvis-orbit-motion') === 'off') { motion = false; autoRotate = false; }
function pad(n) { return String(n).padStart(2,'0'); }
function pretty(file) { return file.replace(/\.html$/i,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]+/g,' ').trim() || file; }
function hash(file) { var n = 0; for (var i=0;i<file.length;i++) n = (Math.imul(n,31) + file.charCodeAt(i)) | 0; return n >>> 0; }
function category(file) { if (/game|town|snake|uno|dragon|battle|play|isle|boggle/i.test(file)) return 'PLAY & EXPLORE'; if (/family|photo|tree|contact|health/i.test(file)) return 'LIFE & FAMILY'; if (/team|server|gpo|dhcp|patch|infra|work|dashboard/i.test(file)) return 'WORK & TOOLS'; if (/\bai\b|agent|colibri|ollama|chat/i.test(pretty(file))) return 'AI & IDEAS'; return 'YOUR COLLECTION'; }
function imageFor(file) { var type = category(file); if (type==='PLAY & EXPLORE'||type==='LIFE & FAMILY') return images[1]; if (type==='WORK & TOOLS') return images[0]; if (type==='AI & IDEAS') return images[2]; return images[hash(file)%images.length]; }
function themeFor(file) { return palettes[hash(file)%palettes.length]; }
function element(tag, cls, text) { var e=document.createElement(tag); if(cls)e.className=cls; if(text!=null)e.textContent=text; return e; }
function fileUrl(file) { return './' + encodeURIComponent(file); }
function current() { return filtered[selected] || null; }
function clean(input) {
 var seen=new Set(), self=''; try { self=decodeURIComponent(new URL(location.href).pathname.split('/').pop()); } catch(_) {}
 return (Array.isArray(input)?input:[]).filter(function(file){
  if(typeof file!=='string'||!file||/[\/\\\x00-\x1f\x7f]/.test(file)||! /\.html$/i.test(file)||/^index\.html$/i.test(file)||file===self||seen.has(file))return false;
  seen.add(file); return true;
 }).sort(function(a,b){return a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});});
}
async function fetchText(url) {
 var controller=new AbortController(), timer=setTimeout(function(){controller.abort();},6000);
 try { var response=await fetch(url,{cache:'no-store',signal:controller.signal,credentials:'same-origin'}); if(!response.ok)throw Error('HTTP '+response.status); return await response.text(); }
 finally { clearTimeout(timer); }
}
async function viaPhp() {
 var text=await fetchText(API+'?_='+Date.now()), data;
 try {data=JSON.parse(text);} catch(_){throw Error('Page list did not return JSON. Check that PHP runs on this server.');}
 if(Array.isArray(data))return clean(data);
 if(data&&Array.isArray(data.files))return clean(data.files);
 if(data&&Array.isArray(data.pages))return clean(data.pages);
 throw Error('Expected a JSON array of HTML filenames.');
}
async function viaListing() {
 var base=new URL('./',location.href), html=await fetchText(base.href), parsed=new DOMParser().parseFromString(html,'text/html'), result=[];
 parsed.querySelectorAll('a[href]').forEach(function(a){
  try {var raw=a.getAttribute('href')||'';if(raw.split('/').includes('..'))return;var link=new URL(raw,base); if(link.origin!==base.origin||!link.pathname.startsWith(base.pathname)||link.search||link.hash)return; var remaining=link.pathname.slice(base.pathname.length); if(!remaining||remaining.indexOf('/')!==-1)return; result.push(decodeURIComponent(remaining));} catch(_){}
 });
 var files=clean(result); if(!files.length)throw Error('No root HTML files found in the directory listing.'); return files;
}
async function detect() {
 if(Array.isArray(PREVIEW_PAGES))return {list:clean(PREVIEW_PAGES),source:'Preview · sample pages',info:[]};
 var errors=[];
 try {return {list:await viaPhp(),source:'Page directory',info:errors};} catch(e){errors.push('data/files.php: '+e.message);}
 try {return {list:await viaListing(),source:'Directory listing',info:errors};} catch(e){errors.push('Listing: '+e.message);}
 var fallback=clean(FALLBACK_PAGES); if(fallback.length)return {list:fallback,source:'Configured pages',info:errors};
 throw Error(errors.join(' · '));
}
function updateCount() { $('count').textContent = (filtered.length===all.length ? all.length : filtered.length+' / '+all.length) + (all.length===1?' page':' pages'); }
function applyFilter() {
 var old=current(), term=$('search').value.trim().toLocaleLowerCase();
 filtered=all.filter(function(f){return (!term||f.toLocaleLowerCase().includes(term)||pretty(f).toLocaleLowerCase().includes(term))&&(!$('favoritesOnly').checked||favorites.has(f));});
 selected=Math.max(0,filtered.indexOf(old)); updateCount(); render();
}
function fillCard(card,file,index) {
 var colors=themeFor(file);card.style.setProperty('--accent',colors[0]);card.style.setProperty('--tone',colors[1]);card.dataset.file=file;
 var photo=element('img','cover-photo');photo.src=imageFor(file);photo.alt='';photo.draggable=false;photo.decoding='async';photo.onerror=function(){card.classList.add('art-missing');};
 var top=element('span','card-top');top.append(element('span',null,'HTML / '+category(file).split(' & ')[0]),element('span','card-number',pad(index+1)));
 var bottom=element('span','card-bottom');bottom.append(element('span','card-label',pretty(file)));var type=element('span','card-type');type.append(element('i'),document.createTextNode('Explore this page'));bottom.append(type);
 card.append(photo,element('span','cover-shade'),top,bottom);
}
function offsetFor(index,length) { var diff=index-selected;if(diff>length/2)diff-=length;if(diff < -length/2)diff+=length;return diff; }
function spiralPosition(distance,width) {
 var n=Math.abs(distance),sign=Math.sign(distance),theta=n*.60;
 var x=sign*Math.sin(theta)*Math.min(520,width*.53), y=distance===0?-5:Math.sin(theta)*sign*-35 + n*n*4;
 return {x:x,y:y,z:distance===0?95:-n*110,scale:distance===0?1:Math.max(.54,1-n*.11),rotateY:sign*-Math.min(29,n*15),rotateZ:sign*Math.min(12,n*4)};
}
function positionCards() {
 var width=$('stage').clientWidth||900;
 nodes.forEach(function(card,file){var index=filtered.indexOf(file);if(index<0)return;var d=offsetFor(index,filtered.length),p=spiralPosition(d,width),visible=Math.abs(d)<=3;
  card.style.transform='translate(-50%,-50%) translate3d('+p.x+'px,'+p.y+'px,'+p.z+'px) rotateY('+p.rotateY+'deg) rotateZ('+p.rotateZ+'deg) scale('+p.scale+')';
  card.style.opacity=visible?(d===0?'1':String(Math.max(.14,1-Math.abs(d)*.22))):'0';card.style.zIndex=String(20-Math.abs(d));card.style.pointerEvents=visible?'auto':'none';
  card.classList.toggle('active',d===0);card.tabIndex=d===0?0:-1;card.setAttribute('aria-hidden',visible?'false':'true');card.setAttribute('aria-label',d===0?'Open '+pretty(file)+' in a new tab':'Select '+pretty(file));card.setAttribute('aria-current',d===0?'true':'false');
 });
}
function renderCards() {
 var needed=new Set();filtered.forEach(function(file,index){if(Math.abs(offsetFor(index,filtered.length))<=3)needed.add(file);});
 nodes.forEach(function(card,file){if(needed.has(file)){if(removeTimers.has(file)){clearTimeout(removeTimers.get(file));removeTimers.delete(file);}return;}card.style.opacity='0';card.style.pointerEvents='none';card.tabIndex=-1;card.setAttribute('aria-hidden','true');if(!removeTimers.has(file))removeTimers.set(file,setTimeout(function(){card.remove();nodes.delete(file);removeTimers.delete(file);},motion?750:0));});
 needed.forEach(function(file){if(nodes.has(file))return;var index=filtered.indexOf(file),card=element('button','orbit-card');card.type='button';fillCard(card,file,index);card.style.opacity='0';card.addEventListener('click',function(){if(Date.now()<suppressClickUntil)return;var i=filtered.indexOf(file);if(i<0)return;stopAuto();if(i===selected){openCurrent();return;}selected=i;renderSelection(true);});$('cards').append(card);nodes.set(file,card);});
 positionCards();
}
function backdrop(file) {
 var image=file?imageFor(file):'';if(!image||image===lastImage)return;lastImage=image;var token=++backdropVersion;var target=activeBackdrop==='A'?'B':'A',next=$('scene'+target),old=$('scene'+activeBackdrop);
 next.onload=function(){if(token!==backdropVersion)return;next.classList.add('active');old.classList.remove('active');activeBackdrop=target;};
 next.onerror=function(){if(token===backdropVersion){old.classList.remove('active');next.classList.remove('active');}};next.src=image;
}
function renderSelection(announce) {
 var file=current();renderCards();$('position').textContent=pad(file?selected+1:0)+' / '+pad(filtered.length);$('progress').style.width=(filtered.length?(selected+1)/filtered.length*100:0)+'%';
 $('previous').disabled=$('next').disabled=filtered.length<2;$('favorite').disabled=!file;
 if(file){$('selectionTitle').textContent=pretty(file);$('selectionFile').textContent=file;$('selectionCategory').textContent=category(file);$('launch').href=fileUrl(file);$('launch').target='_blank';$('launch').rel='noopener noreferrer';$('launch').setAttribute('aria-label','Launch '+pretty(file)+' in a new tab');$('launch').classList.remove('disabled');$('launch').setAttribute('aria-disabled','false');$('stageGlow').style.setProperty('--glow',themeFor(file)[0]);$('favorite').setAttribute('aria-pressed',favorites.has(file)?'true':'false');$('favorite').setAttribute('aria-label',(favorites.has(file)?'Remove ':'Add ')+pretty(file)+(favorites.has(file)?' from favorites':' to favorites'));backdrop(file);if(announce)$('announcement').textContent=pretty(file)+', page '+(selected+1)+' of '+filtered.length;}
 else {$('launch').removeAttribute('href');$('launch').setAttribute('aria-disabled','true');$('launch').classList.add('disabled');$('favorite').setAttribute('aria-pressed','false');}
}
function renderGrid() {
 $('grid').replaceChildren();filtered.forEach(function(file,index){var card=element('article','directory-card'),colors=themeFor(file);card.style.setProperty('--accent',colors[0]);card.style.setProperty('--tone',colors[1]);
  var a=element('a','directory-link');a.href=fileUrl(file);a.target='_blank';a.rel='noopener noreferrer';a.setAttribute('aria-label','Open '+pretty(file)+' in a new tab');if(PREVIEW_PAGES)a.addEventListener('click',function(e){e.preventDefault();showPreviewNotice();});var wrap=element('div','directory-cover-wrap'),img=element('img','directory-cover');img.src=imageFor(file);img.alt='';img.loading='lazy';img.decoding='async';img.onerror=function(){img.style.visibility='hidden';};wrap.append(img);
  var top=element('div','card-top',category(file)),bottom=element('div','card-bottom');bottom.append(element('span','card-label',pretty(file)),element('span','directory-filename',file));a.append(wrap,top,bottom);
  var star=element('button','directory-favorite',favorites.has(file)?'★':'☆');star.type='button';star.setAttribute('aria-pressed',favorites.has(file)?'true':'false');star.setAttribute('aria-label',(favorites.has(file)?'Unfavorite ':'Favorite ')+pretty(file));star.addEventListener('click',function(){toggleFavorite(file);});card.append(a,star);$('grid').append(card);
 });
}
function render() {
 var empty=filtered.length===0;$('empty').hidden=!empty;$('orbitPanel').hidden=empty||view!=='spiral';$('gridPanel').hidden=empty||view!=='grid';$('orbitView').classList.toggle('active',view==='spiral');$('gridView').classList.toggle('active',view==='grid');$('orbitView').setAttribute('aria-pressed',view==='spiral'?'true':'false');$('gridView').setAttribute('aria-pressed',view==='grid'?'true':'false');
 if(empty){var filtering=Boolean($('search').value.trim()||$('favoritesOnly').checked);$('emptyTitle').textContent=filtering?'No matching pages':hasLoaded?'Your next page starts here.':'Looking for your pages…';$('emptyMessage').textContent=filtering?'Try another search or turn off the favorites filter.':hasLoaded?'Add HTML files alongside index.html. Your existing page directory will list them here.':'Connecting to the existing page directory. This usually takes a moment.';$('clearSearch').hidden=!filtering;$('help').hidden=filtering||!lastDiagnostics;$('diagnostics').textContent=lastDiagnostics;}
 renderSelection(false);if(view==='grid')renderGrid();updateCount();updateRotation();
}
function move(step,manual) {if(filtered.length<2)return;if(manual)stopAuto();selected=(selected+step+filtered.length)%filtered.length;renderSelection(Boolean(manual));}
function openCurrent() {if(PREVIEW_PAGES){showPreviewNotice();return;}var f=current();if(f)window.open(fileUrl(f),'_blank','noopener,noreferrer');}
function toggleFavorite(file) {if(!file)return;if(favorites.has(file))favorites.delete(file);else favorites.add(file);storageSet('jarvis-orbit-favorites',JSON.stringify(Array.from(favorites)));if($('favoritesOnly').checked)applyFilter();else{renderSelection(false);if(view==='grid')renderGrid();}}
function stopAuto() {autoRotate=false;updateRotation();}
function updateRotation() {clearInterval(autoTimer);autoTimer=0;var on=autoRotate&&motion&&!motionQuery.matches;$('autoRotate').setAttribute('aria-pressed',on?'true':'false');$('rotationIcon').textContent=on?'Ⅱ':'▷';$('rotationLabel').textContent=on?'Auto rotate':'Rotation paused';if(on&&filtered.length>1&&view==='spiral')autoTimer=setInterval(function(){if(!document.hidden&&!hovering&&!stageFocused)move(1,false);},6500);}
function setMotion(enabled) {motion=enabled&&!motionQuery.matches;document.body.classList.toggle('motion-paused',!motion);$('motionToggle').setAttribute('aria-pressed',motion?'true':'false');$('motionLabel').textContent=motion?'Ambient motion on':'Ambient motion off';if(!motion)autoRotate=false;updateRotation();}
async function scan() {
 if(busy||document.hidden)return;busy=true;$('refresh').classList.add('scanning');$('refresh').disabled=true;
 try {var result=await detect();lastDiagnostics=result.info.join(' · ');lastSource=result.source;hasLoaded=true;all=result.list;$('sourceLabel').textContent=result.source+' · '+all.length+' found';$('sourceDot').style.background='#86e6c5';$('connectionMessage').hidden=true;applyFilter();}
 catch(e){lastDiagnostics=e.message;hasLoaded=true;$('sourceLabel').textContent=all.length?'Showing last discovered pages':'Page directory unavailable';$('sourceDot').style.background='#ffc783';$('connectionMessage').hidden=false;$('connectionMessage').textContent=all.length?'Could not refresh right now. The last discovered pages are still available.':'Could not read the page directory. Keep data/files.php in place and open this page through your web server.';render();}
 finally {busy=false;$('refresh').disabled=false;$('refresh').classList.remove('scanning');}
}
function showPreviewNotice() {$('connectionMessage').hidden=false;$('connectionMessage').textContent='Preview only: these are sample filenames. After upload, the launcher shows your real root HTML pages and opens them.';}
$('launch').addEventListener('click',function(e){if(PREVIEW_PAGES){e.preventDefault();showPreviewNotice();}});
function clock() {var d=new Date();$('clock').textContent=d.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});$('date').textContent=d.toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'});}
$('search').addEventListener('input',function(){stopAuto();applyFilter();});
$('favoritesOnly').addEventListener('change',applyFilter);
$('clearSearch').addEventListener('click',function(){$('search').value='';$('favoritesOnly').checked=false;applyFilter();$('search').focus();});
$('previous').addEventListener('click',function(){move(-1,true);});$('next').addEventListener('click',function(){move(1,true);});
$('favorite').addEventListener('click',function(){toggleFavorite(current());});
$('refresh').addEventListener('click',scan);
$('orbitView').addEventListener('click',function(){view='spiral';render();});$('gridView').addEventListener('click',function(){view='grid';render();});
$('autoRotate').addEventListener('click',function(){if(!motion&&!motionQuery.matches)setMotion(true);autoRotate=!autoRotate;updateRotation();});
$('motionToggle').addEventListener('click',function(){setMotion(!motion);storageSet('jarvis-orbit-motion',motion?'on':'off');});
if(motionQuery.addEventListener)motionQuery.addEventListener('change',function(){setMotion(!motionQuery.matches&&storageGet('jarvis-orbit-motion')!=='off');});
$('stage').addEventListener('mouseenter',function(){hovering=true;});$('stage').addEventListener('mouseleave',function(){hovering=false;});
$('stage').addEventListener('focusin',function(){stageFocused=true;});$('stage').addEventListener('focusout',function(e){stageFocused=$('stage').contains(e.relatedTarget);});
$('stage').addEventListener('keydown',function(e){if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1,true);if(e.target!==$('stage')){var active=nodes.get(current());if(active)active.focus({preventScroll:true});}}else if(e.key==='Enter'&&e.target===$('stage')){e.preventDefault();openCurrent();}else if(e.key==='Home'||e.key==='End'){e.preventDefault();stopAuto();selected=e.key==='Home'?0:Math.max(0,filtered.length-1);renderSelection(true);}});
document.addEventListener('keydown',function(e){if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)&&!e.target.isContentEditable){e.preventDefault();$('search').focus();}if(e.key==='Escape'&&e.target===$('search')){$('search').value='';applyFilter();$('search').blur();}});
$('stage').addEventListener('pointerdown',function(e){if(e.isPrimary===false||e.button>0)return;startPointer={x:e.clientX,y:e.clientY,id:e.pointerId};});
$('stage').addEventListener('pointermove',function(e){if(!startPointer||e.pointerId!==startPointer.id)return;var dx=e.clientX-startPointer.x,dy=e.clientY-startPointer.y;if(Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy))suppressClickUntil=Date.now()+500;});
window.addEventListener('pointerup',function(e){if(!startPointer||e.pointerId!==startPointer.id)return;var dx=e.clientX-startPointer.x,dy=e.clientY-startPointer.y;startPointer=null;if(Math.abs(dx)>35&&Math.abs(dx)>Math.abs(dy)*1.2){suppressClickUntil=Date.now()+500;move(dx>0?-1:1,true);}});
window.addEventListener('pointercancel',function(){startPointer=null;});
var resizeFrame=0;window.addEventListener('resize',function(){cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(positionCards);});
document.addEventListener('visibilitychange',function(){if(!document.hidden){clock();scan();}updateRotation();});
clock();setInterval(clock,1000);setMotion(motion);render();scan();setInterval(scan,RESCAN_MS);
})();
