import {directions,modes} from './data.js';
import {getCase,esc,title,pill,button,gatewayLabel,throughput,option,assetURL,publicFormUrl} from './ui.js';
import {mainPort,matches} from './similarity.js';

const colors=['#126c62','#aa642b','#5b66a8','#8e547a','#577b80'];
let shapeCache;

function worldShapes(topo) {
  const {scale,translate}=topo.transform;
  const arcs=topo.arcs.map(arc=>{
    let x=0,y=0;
    return arc.map(([dx,dy])=>{x+=dx;y+=dy;return [y*scale[1]+translate[1],x*scale[0]+translate[0]];});
  });
  function ring(ids) {
    const points=ids.flatMap((id,index)=>{
      const points=id>=0?arcs[id]:[...arcs[~id]].reverse();
      return index?points.slice(1):points;
    });
    let prev=null;
    return points.map(([lat,lon])=>{
      if (prev!==null) {
        while(lon-prev>180) lon-=360;
        while(lon-prev< -180) lon+=360;
      }
      prev=lon; return [lat,lon];
    });
  }
  return topo.objects.countries.geometries.filter(x=>x.properties?.name!=='Antarctica').flatMap(geom=>{
    const polygons=geom.type==='MultiPolygon'?geom.arcs:[geom.arcs];
    return polygons.flatMap(poly=>{
      const rings=poly.map(ring);
      const edge=rings[0];
      if (edge.some(([,lon])=>lon>180)) return [rings,rings.map(r=>r.map(([a,b])=>[a,b-360]))];
      if (edge.some(([,lon])=>lon< -180)) return [rings,rings.map(r=>r.map(([a,b])=>[a,b+360]))];
      return [rings];
    });
  });
}
function coordinate(lat,lon) {return Number.isFinite(lat)&&Number.isFinite(lon)?[lat,lon]:null;}
function terminalPoint(c,item) {return coordinate(item?.terminalPin.lat,item?.terminalPin.lon)||coordinate(c.lat,c.lon);}
const textNode=(text,cls)=>Object.assign(document.createElement('span'),{className:cls||'',textContent:text});
const legends={submissions:['Submitted','Awaiting entry'],direction:directions,mode:modes,gateway:['One seaport','Multiple seaports'],border:['Domestic gateway','Cross-border gateway','Country not reported']};
const values=(key,row,c)=>{
  if (!row) return null;
  if (key==='submissions') return 'Submitted';
  if (key==='direction') return row.direction;
  if (key==='mode') return mainPort(row).mode;
  if (key==='gateway') return row.gateways.length>1?'Multiple seaports':'One seaport';
  const country=mainPort(row).country;
  return country?(country.toLowerCase()===c.country.toLowerCase()?'Domestic gateway':'Cross-border gateway'):'Country not reported';
};

export function createMap(root,state,onCompare) {
  const L=globalThis.L;
  const {mapSelected:selected,mapColor:colour}=state;
  let focused=selected||'', colorBy=colour||'submissions', lens='Same variables';
  root.innerHTML=title('World atlas','Select an inland terminal to explore its gateway connections.',`<span id="submission-count">${pill(`${state.submissions.length} of ${state.cases.length} submitted`)}</span>${button('Copy student link','data-atlas="link"')}`)+
    `<div class="map-layout"><section class="panel map-frame" aria-label="World map of seminar terminals">
      <div id="atlas-map" aria-label="Interactive map. All terminals are also listed alongside."></div>
      <div class="map-toolbar"><label>Colour by <select id="map-colour" class="filter">${[['submissions','Submission status'],['direction','Development direction'],['mode','Gateway mode'],['gateway','Number of seaports'],['border','Domestic / cross-border'],...(state.highlightTheme?[['theme','Selected theme']]:[])].map(([key,label])=>option(key,label,key===colorBy)).join('')}</select></label>${button('World overview','data-atlas="reset"','small')}</div><div class="map-legend" id="map-legend"></div>
    </section><aside class="panel inner" id="map-sidebar"></aside></div><p class="compact-note">Basemap: Natural Earth / World Atlas. Pins are approximate. Dashed connectors show the reported links schematically.</p>`;
  const map=L.map(root.querySelector('#atlas-map'),{minZoom:1,maxZoom:12,zoomSnap:.25,zoomDelta:.75,worldCopyJump:false,preferCanvas:true,attributionControl:false,maxBounds:[[-85,-205],[85,205]],maxBoundsViscosity:.7});
  L.control.attribution({prefix:false}).addAttribution('Natural Earth / World Atlas').addTo(map);
  const renderBase=L.canvas({padding:.45}).addTo(map);
  shapeCache??=fetch(assetURL('world.json')).then(response=>response.json()).then(worldShapes).catch(()=>[]);
  shapeCache.then(shapes=>{
    if (!active) return;
    for (const shape of shapes) L.polygon(shape,{renderer:renderBase,interactive:false,stroke:true,color:'#f2f8f6',weight:.6,fillColor:'#bdd8d1',fillOpacity:1}).addTo(map);
    renderBase.getPane().style.zIndex='320';
    marks.bringToFront?.();
  });
  map.createPane('mapMarkers');map.getPane('mapMarkers').style.zIndex='440';
  const markerRenderer=L.canvas({pane:'mapMarkers',padding:.4});
  const marks=L.layerGroup().addTo(map);
  let active=true;
  const find=id=>state.submissions.find(i=>i.caseId===id);
  const sidebar=root.querySelector('#map-sidebar');
  function all() {
    focused='';state.mapSelected='';
    map.fitBounds([[-48,-170],[65,180]],{padding:[15,20],animate:false});
    update();
  }
  function open(id,move=true) {
    focused=id;state.mapSelected=id;
    const c=getCase(id,state.cases), data=find(id), point=c&&terminalPoint(c,data);
    if (move && point) {
      const ports=(data?.gateways||[]).map(p=>coordinate(p.lat,p.lon)).filter(Boolean);
      if (ports.length) map.fitBounds([point,...ports],{padding:[72,72],maxZoom:9,animate:false});
      else map.setView(point,6,{animate:false});
    }
    update();
  }
  function layer() {
    marks.clearLayers();
    const themeMode=colorBy==='theme'&&state.highlightTheme;
    const palette=themeMode?[state.highlightTheme.theme,'Other submitted cases']:(legends[colorBy]||legends.submissions);
    for (const c of state.cases) {
      const row=find(c.id), point=terminalPoint(c,row);
      if (!point) continue;
      const normal=values(colorBy,row,c);
      const color=themeMode?(state.highlightTheme.caseIds.includes(c.id)?colors[0]:'#96a8aa'):colors[Math.max(0,palette.indexOf(normal))];
      const circle=L.circleMarker(point,{renderer:markerRenderer,radius:c.id===focused?9:6.5,color:row?'white':'#507b7d',weight:2,fillColor:row?color:'white',fillOpacity:1}).addTo(marks);
      circle.bindTooltip(textNode(c.name),{direction:'top',permanent:c.id===focused,className:'port-label',offset:[0,-4]});
      circle.on('click',()=>open(c.id));
    }
    const c=getCase(focused,state.cases), data=find(focused), point=c&&terminalPoint(c,data);
    if (point && data) for (const [index,p] of data.gateways.entries()) {
      const end=coordinate(p.lat,p.lon);
      if (!end) continue;
      const main=index===data.mainGateway;
      L.polyline([point,end],{renderer:markerRenderer,weight:main?3.5:2.4,color:main?'#126c62':'#6e7777',dashArray:'7 7',opacity:.93,interactive:false}).addTo(marks);
      L.circleMarker(end,{renderer:markerRenderer,radius:7,color:'white',weight:2,fillColor:'#b47632',fillOpacity:1}).addTo(marks).bindTooltip(textNode(p.name),{direction:'right',permanent:main,className:'port-label',offset:[3,0]});
      const mid=[(point[0]+end[0])/2,(point[1]+end[1])/2];
      if(main) L.tooltip({permanent:true,interactive:false,direction:'bottom',offset:[0,7],className:'route-label'}).setLatLng(mid).setContent(textNode(`${p.km===null?'Distance unknown':`${p.km.toLocaleString()} km`} · ${p.mode}`)).addTo(marks);
    }
    const items=focused?['Inland terminal','Seaport','Dashed line: reported connection']:palette;
    root.querySelector('#map-legend').innerHTML=items.map((name,i)=>`<span class="legend-item"><span class="dot ${focused&&i===1?'gateway-pin':name==='Awaiting entry'?'hollow':''}" ${focused?'':`style="--dot:${themeMode&&i===1?'#96a8aa':colors[i]}"`}></span>${esc(name)}</span>`).join('')+(!focused&&colorBy!=='submissions'?'<span class="legend-item"><span class="dot hollow"></span>Awaiting entry</span>':'');
  }
  function panel() {
    const c=getCase(focused,state.cases), row=find(focused);
    if (!c) {
      sidebar.innerHTML=`<div class="panel-head"><h2>Terminal cases</h2>${pill(`${state.cases.length} listed`,'neutral')}</div><ul class="atlas-list">${state.cases.map(c=>`<li><button type="button" data-case="${c.id}"><span>${esc(c.name)}</span><span class="case-meta">${terminalPoint(c,find(c.id))?esc(c.country):'Pin pending'}</span><span class="dot ${find(c.id)?'':'hollow'}" title="${find(c.id)?'Submitted':'Awaiting entry'}"></span></button></li>`).join('')}</ul>`;
      return;
    }
    sidebar.innerHTML=`<div class="panel-head"><h2>${esc(c.name)}</h2>${pill(row?'Submitted':'Awaiting entry',row?'':'neutral')}</div><div class="muted">${esc(c.country)}</div>`+
      (!row?'<p class="compact-note">Case details appear here after the group submits.</p>':`
      <div class="case-details"><section><h3>Role in the corridor</h3><p>${esc(row.role)}</p></section><section><h3>Gateway connections</h3><ul>${row.gateways.map((p,i)=>`<li><strong>${esc(p.name)}</strong>${i===row.mainGateway?' · Main':''}<br>${esc(p.mode)} · ${esc(gatewayLabel(p))}${p.country&&p.country.toLowerCase()!==c.country.toLowerCase()?` · Cross-border (${esc(p.country)})`:''}${p.via?`<br>Via ${esc(p.via)}`:''}${p.lat===null?'<br>Gateway pin pending':''}</li>`).join('')}</ul></section>
      <dl class="kv"><dt>Development direction</dt><dd>${esc(row.direction)}</dd><dt>Annual throughput</dt><dd>${esc(throughput(row))}</dd><dt>Group dry-port assessment</dt><dd><strong>${esc(row.assessment)}</strong> · ${esc(row.why)}</dd></dl>
      <section><h3>Find similar cases</h3><label class="field">Similarity lens<select id="lens">${['Same variables','Connections','Services','Combined'].map(x=>option(x,x,x===lens)).join('')}</select></label><div class="match-list">${matches(row,state.submissions,state.themes,lens).map(match=>`<button type="button" class="btn small" data-match="${match.caseId}"><span>${esc(getCase(match.caseId,state.cases).name)}<small>${esc(match.same?`${match.same.length} of ${match.compared} variables match · ${match.same.join(', ')}`:match.explanation.join(' · ')||'Comparable gateway structure')}</small></span></button>`).join('')||'<span class="compact-note">More comparable case information is needed.</span>'}</div><p class="compact-note">${lens==='Same variables'?'Ranked by number of matching variables. Missing values are skipped.':lens==='Services'&&!state.themes.some(t=>t.field==='Services')?'Matches currently use the groups’ exact service wording.':'Matches use shared, reported information.'}</p></section></div>`);
  }
  function update() {root.querySelector('#submission-count').innerHTML=pill(`${state.submissions.length} of ${state.cases.length} submitted`);layer();panel();}
  root.onclick=e=>{
    const action=e.target.closest('button');if (!action) return;
    if (action.dataset.case) open(action.dataset.case);
    if (action.dataset.match) onCompare(focused,action.dataset.match);
    if (action.dataset.atlas==='reset') all();
    if (action.dataset.atlas==='link') navigator.clipboard.writeText(publicFormUrl).then(()=>action.textContent='Link copied').catch(()=>action.textContent='Copy unavailable');
  };
  root.onchange=e=>{
    if (e.target.id==='map-colour') {colorBy=e.target.value;state.mapColor=colorBy;update();}
    if (e.target.id==='lens') {lens=e.target.value;panel();root.querySelector('#lens')?.focus();}
  };
  if (selected) open(selected); else all();
  return {update,destroy(){active=false;map.remove();}};
}
