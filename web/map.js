import {directions} from './data.js';
import {getCase,esc,title,pill,button,gatewayLabel,throughput,option,assetURL,publicFormUrl} from './ui.js';
import {medianThroughput,similarCases} from './similarity.js';
import {equalEarthCRS,splitConnection,worldOutline,worldShapes} from './equal-earth.js';

const colors=['#126c62','#aa642b','#5b66a8','#8e547a','#577b80'];
let shapeCache;

function coordinate(lat,lon) {return Number.isFinite(lat)&&Number.isFinite(lon)?[lat,lon]:null;}
function terminalPoint(c,item) {return coordinate(item?.terminalPin.lat,item?.terminalPin.lon)||coordinate(c.lat,c.lon);}
const textNode=(text,cls)=>Object.assign(document.createElement('span'),{className:cls||'',textContent:text});
const legends={direction:directions,gateway:['One seaport','Multiple seaports']};
const values=(key,row)=>{
  if (!row) return null;
  if (key==='direction') return row.direction;
  if (key==='gateway') return row.gateways.length>1?'Multiple seaports':'One seaport';
};

export function createMap(root,state) {
  const L=globalThis.L;
  const {mapSelected:selected,mapColor:colour}=state;
  let focused=selected||'', colorBy=colour||'direction';
  root.innerHTML=title('Locations of dry port cases','Select an inland terminal to explore its gateway connections.',`<span id="submission-count">${pill(`${state.submissions.length} of ${state.cases.length} submitted`)}</span>${button('Copy student link','data-atlas="link"')}`)+
    `<div class="map-layout"><section class="panel map-frame" aria-label="World map of seminar terminals">
      <div id="atlas-map" aria-label="Interactive map. All terminals are also listed alongside."></div>
      <div class="map-toolbar"><label>Colour by <select id="map-colour" class="filter">${[['direction','Development direction'],['gateway','Number of seaports'],...(state.highlightTheme?[['theme','Selected theme']]:[])].map(([key,label])=>option(key,label,key===colorBy)).join('')}</select></label>${button('World overview','data-atlas="reset"','small')}</div><div class="map-legend" id="map-legend"></div>
    </section><aside class="panel inner" id="map-sidebar"></aside></div><p class="compact-note">Equal Earth projection · Natural Earth / World Atlas. Pins are approximate. Dashed connectors show the reported links schematically.</p>`;
  const crs=equalEarthCRS(L);
  const worldBounds=crs.projection.bounds;
  const maxBounds=L.latLngBounds(crs.unproject(worldBounds.min),crs.unproject(worldBounds.max));
  const map=L.map(root.querySelector('#atlas-map'),{crs,minZoom:-2,maxZoom:12,zoomSnap:.25,zoomDelta:.75,preferCanvas:true,attributionControl:false,maxBounds,maxBoundsViscosity:.7});
  L.control.attribution({prefix:false}).addAttribution('Equal Earth · Natural Earth / World Atlas').addTo(map);
  const renderBase=L.canvas({padding:.45}).addTo(map);
  L.polygon(worldOutline,{renderer:renderBase,interactive:false,stroke:true,color:'#acc4c7',weight:1,fillColor:'#e3f1f3',fillOpacity:1,smoothFactor:0}).addTo(map);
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
  function fit(bounds,padding,maxZoom) {
    const size=map.getSize();
    const available=L.point(Math.max(1,size.x-2*padding),Math.max(1,size.y-2*padding));
    const [origin,corner]=[bounds.min,bounds.max].map(p=>crs.transformation.transform(p,crs.scale(0)));
    const span=L.point(Math.abs(corner.x-origin.x),Math.abs(corner.y-origin.y));
    const zoom=Math.floor(Math.log2(Math.min(available.x/span.x,available.y/span.y))*4)/4;
    map.setView(crs.unproject(bounds.getCenter()),Math.min(zoom,maxZoom),{animate:false});
  }
  function all() {
    focused='';state.mapSelected='';
    fit(worldBounds,22,map.getMaxZoom());
    update();
  }
  function open(id,move=true) {
    focused=id;state.mapSelected=id;
    const c=getCase(id,state.cases), data=find(id), point=c&&terminalPoint(c,data);
    if (move && point) {
      const ports=(data?.gateways||[]).map(p=>coordinate(p.lat,p.lon)).filter(Boolean);
      if (ports.length) fit(L.bounds([point,...ports].map(coords=>crs.project(L.latLng(coords)))),58,9);
      else map.setView(point,6,{animate:false});
    }
    update();
  }
  function layer() {
    marks.clearLayers();
    const themeMode=colorBy==='theme'&&state.highlightTheme;
    const palette=themeMode?[state.highlightTheme.theme,'Other submitted cases']:(legends[colorBy]||legends.direction);
    for (const c of state.cases) {
      const row=find(c.id), point=terminalPoint(c,row);
      if (!point) continue;
      const normal=values(colorBy,row);
      const color=themeMode?(state.highlightTheme.caseIds.includes(c.id)?colors[0]:'#96a8aa'):colors[Math.max(0,palette.indexOf(normal))];
      const circle=L.circleMarker(point,{renderer:markerRenderer,radius:c.id===focused?9:6.5,color:row?'white':'#507b7d',weight:2,fillColor:row?color:'white',fillOpacity:1}).addTo(marks);
      circle.bindTooltip(textNode(c.name),{direction:'top',permanent:c.id===focused,className:'port-label',offset:[0,-4]});
      circle.on('click',()=>open(c.id));
    }
    const c=getCase(focused,state.cases), data=find(focused), point=c&&terminalPoint(c,data);
    if (point && data) for (const p of data.gateways) {
      const end=coordinate(p.lat,p.lon);
      if (!end) continue;
      const onlyConnection=data.gateways.length===1;
      const segments=splitConnection(point,end);
      const link=L.polyline(segments,{renderer:markerRenderer,weight:3,color:'#126c62',dashArray:'7 7',opacity:.93,interactive:!onlyConnection}).addTo(marks);
      L.circleMarker(end,{renderer:markerRenderer,radius:7,color:'white',weight:2,fillColor:'#b47632',fillOpacity:1}).addTo(marks).bindTooltip(textNode(p.name),{direction:'right',permanent:onlyConnection,className:'port-label',offset:[3,0]});
      const label=textNode(gatewayLabel(p));
      if (onlyConnection) {
        const [from,to]=segments[0].map(coords=>crs.project(L.latLng(coords)));
        const mid=crs.unproject(from.add(to).divideBy(2));
        L.tooltip({permanent:true,interactive:false,direction:'bottom',offset:[0,7],className:'route-label'}).setLatLng(mid).setContent(label).addTo(marks);
      } else link.bindTooltip(label,{sticky:true,className:'route-label'});
    }
    const items=focused?['Inland terminal','Seaport','Dashed line: reported connection']:palette;
    root.querySelector('#map-legend').innerHTML=items.map((name,i)=>`<span class="legend-item"><span class="dot ${focused&&i===1?'gateway-pin':''}" ${focused?'':`style="--dot:${themeMode&&i===1?'#96a8aa':colors[i]}"`}></span>${esc(name)}</span>`).join('');
  }
  function panel() {
    const c=getCase(focused,state.cases), row=find(focused);
    if (!c) {
      sidebar.innerHTML=`<div class="panel-head"><h2>Terminal cases</h2>${pill(`${state.cases.length} listed`,'neutral')}</div><ul class="atlas-list">${state.cases.map(c=>`<li><button type="button" data-case="${c.id}"><span>${esc(c.name)}</span><span class="case-meta">${terminalPoint(c,find(c.id))?esc(c.country):'Pin pending'}</span><span class="dot ${find(c.id)?'':'hollow'}" title="${find(c.id)?'Submitted':'Awaiting entry'}"></span></button></li>`).join('')}</ul>`;
      return;
    }
    sidebar.innerHTML=`<div class="panel-head"><h2>${esc(c.name)}</h2>${pill(row?'Submitted':'Awaiting entry',row?'':'neutral')}</div><div class="muted">${esc(c.country)}</div>`+
      (!row?'<p class="compact-note">Case details appear here after the group submits.</p>':`
      <div class="case-details"><section><h3>Seaport(s) connected to the dry port</h3><ul>${row.gateways.map(p=>`<li><strong>${esc(p.name)}</strong><br>${esc(gatewayLabel(p))}${p.country&&p.country.toLowerCase()!==c.country.toLowerCase()?` · Cross-border (${esc(p.country)})`:''}${p.via?`<br>Via ${esc(p.via)}`:''}${p.lat===null?'<br>Gateway pin pending':''}</li>`).join('')}</ul></section>
      <dl class="kv"><dt>Development direction</dt><dd>${esc(row.direction)}</dd><dt>Qualitative appreciation of distance</dt><dd>${esc(row.distanceClass&&row.distanceClass!=='Unknown'?row.distanceClass:'Not reported')}</dd><dt>Annual throughput</dt><dd>${esc(throughput(row))}</dd><dt>Is it a dry-port?</dt><dd><strong>${esc(row.assessment)}</strong> · ${esc(row.why)}</dd></dl>
      <section><h3>Similar cases</h3><div class="match-list">${similarCases(row,state.submissions,medianThroughput(state.submissions)).map(match=>`<button type="button" class="btn small" data-match="${match.caseId}"><span>${esc(getCase(match.caseId,state.cases).name)}<small>${esc(`${match.same.length} of ${match.compared} variables match · ${match.same.map(item=>item.label).join(', ')}`)}</small></span></button>`).join('')||'<span class="compact-note">No matching cases with at least two comparable variables.</span>'}</div></section></div>`);
  }
  function update() {root.querySelector('#submission-count').innerHTML=pill(`${state.submissions.length} of ${state.cases.length} submitted`);layer();panel();}
  root.onclick=e=>{
    const action=e.target.closest('button');if (!action) return;
    if (action.dataset.case) open(action.dataset.case);
    if (action.dataset.match) open(action.dataset.match);
    if (action.dataset.atlas==='reset') all();
    if (action.dataset.atlas==='link') navigator.clipboard.writeText(publicFormUrl).then(()=>action.textContent='Link copied').catch(()=>action.textContent='Copy unavailable');
  };
  root.onchange=e=>{
    if (e.target.id==='map-colour') {colorBy=e.target.value;state.mapColor=colorBy;update();}
  };
  if (selected) open(selected); else all();
  return {update,destroy(){active=false;map.remove();}};
}
