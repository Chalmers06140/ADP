// Spherical Equal Earth projection, Šavrič, Patterson and Jenny (2018).
// https://proj.org/en/stable/operations/projections/eqearth.html
const radians=Math.PI/180;
const m=Math.sqrt(3)/2;
const a1=1.340264, a2=-0.081106, a3=0.000893, a4=0.003796;
const thetaAtPole=Math.asin(m);
const northing=t=>t*(a1+t**2*(a2+t**4*(a3+t**2*a4)));
const derivative=t=>a1+t**2*(3*a2+t**4*(7*a3+9*t**2*a4));
const maxY=northing(thetaAtPole);
const maxX=Math.PI/(m*a1);

export function projectEqualEarth(lat,lon) {
  const theta=Math.asin(m*Math.sin(lat*radians));
  return {x:lon*radians*Math.cos(theta)/(m*derivative(theta)),y:northing(theta)};
}

export function unprojectEqualEarth(x,y) {
  y=Math.max(-maxY,Math.min(maxY,y));
  let theta=y;
  for (let i=0;i<12;i++) {
    const step=(northing(theta)-y)/derivative(theta);
    theta-=step;
    if (Math.abs(step)<1e-12) break;
  }
  const sinLat=Math.sin(theta)/m;
  return {lat:Math.asin(Math.max(-1,Math.min(1,sinLat)))/radians,
    lng:x*m*derivative(theta)/Math.cos(theta)/radians};
}

export function equalEarthCRS(L) {
  return L.extend({},L.CRS.Earth,{
    code:'Equal Earth',
    wrapLng:undefined,
    projection:{
      bounds:L.bounds([-maxX,-maxY],[maxX,maxY]),
      project({lat,lng}) {const {x,y}=projectEqualEarth(lat,lng);return L.point(x,y);},
      unproject({x,y}) {const {lat,lng}=unprojectEqualEarth(x,y);return L.latLng(lat,lng);}
    },
    transformation:new L.Transformation(0.5/maxX,0.5,-0.5/maxX,0.5)
  });
}

function meridian(from,to,lon) {
  const steps=Math.max(1,Math.ceil(Math.abs(to-from)/2));
  return Array.from({length:steps},(_,i)=>[from+(to-from)*i/steps,lon]);
}

export const worldOutline=[...meridian(-90,90,180),[90,180],...meridian(90,-90,-180),[-90,-180]];

function clipLongitude(ring,boundary,side) {
  const clipped=[];
  let previous=ring.at(-1);
  for (const point of ring) {
    const inside=side*(point[1]-boundary)>=0;
    const wasInside=side*(previous[1]-boundary)>=0;
    if (inside!==wasInside) {
      const ratio=(boundary-previous[1])/(point[1]-previous[1]);
      clipped.push([previous[0]+ratio*(point[0]-previous[0]),boundary]);
    }
    if (inside) clipped.push(point);
    previous=point;
  }
  return clipped;
}

function visibleRing(ring,offset) {
  const shifted=offset?ring.map(([lat,lon])=>[lat,lon+offset]):ring;
  const clipped=clipLongitude(clipLongitude(shifted,-180,1),180,-1);
  return clipped.flatMap((point,i)=>{
    const next=clipped[(i+1)%clipped.length];
    const [lat,lon]=point;
    return Math.abs(lon)===180&&lon===next[1]?meridian(lat,next[0],lon):[point];
  });
}

export function worldShapes(topo) {
  const {scale,translate}=topo.transform;
  const arcs=topo.arcs.map(arc=>{
    let x=0,y=0;
    return arc.map(([dx,dy])=>{x+=dx;y+=dy;return [y*scale[1]+translate[1],x*scale[0]+translate[0]];});
  });
  function ring(ids,antarctica) {
    const coordinates=ids.flatMap((id,index)=>{
      const points=id>=0?arcs[id]:[...arcs[~id]].reverse();
      return index?points.slice(1):points;
    });
    const first=coordinates[0], coastEnd=coordinates.at(-2);
    // The polar coastline spans the seam. Close the mainland through the South Pole.
    if (antarctica&&Math.abs(coastEnd[1]-first[1])===360) {
      return [...coordinates.slice(0,-1),[-90,coastEnd[1]],[-90,first[1]]];
    }
    let previous=first[1];
    return coordinates.map(([lat,lon])=>{
      while (lon-previous>180) lon-=360;
      while (lon-previous< -180) lon+=360;
      previous=lon;
      return [lat,lon];
    });
  }
  return topo.objects.countries.geometries.flatMap(geom=>{
    const antarctica=geom.properties?.name==='Antarctica';
    const polygons=geom.type==='MultiPolygon'?geom.arcs:[geom.arcs];
    return polygons.flatMap(poly=>{
      const rings=poly.map(ids=>ring(ids,antarctica));
      const outer=rings[0];
      const offsets=[0];
      if (outer.some(([,lon])=>lon>180)) offsets.push(-360);
      if (outer.some(([,lon])=>lon< -180)) offsets.push(360);
      return offsets.map(offset=>rings.map(points=>visibleRing(points,offset)).filter(points=>points.length>=3));
    }).filter(polygon=>polygon.length>0);
  });
}

export function splitConnection(start,end) {
  const delta=end[1]-start[1];
  if (Math.abs(delta)<=180) return [[start,end]];
  const wrappedEnd=end[1]-Math.sign(delta)*360;
  const seam=-Math.sign(delta)*180;
  const fraction=(seam-start[1])/(wrappedEnd-start[1]);
  const latitude=wrappedEnd===start[1]?end[0]:start[0]+fraction*(end[0]-start[0]);
  return [[start,[latitude,seam]],[[latitude,-seam],end]];
}
