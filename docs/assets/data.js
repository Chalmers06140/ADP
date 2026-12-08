export const cases = [
  ['metroport','MetroPort','New Zealand',-36.91,174.82],
  ['virginia','Virginia Inland Port','USA',38.98,-78.15],
  ['zaragoza','Terminal Marítima de Zaragoza (tmZ)','Spain',41.71,-0.86],
  ['nairobi','Nairobi Inland Container Depot','Kenya',-1.33,36.89],
  ['sumare','Terminal de Sumaré (Brado)','Brazil',-22.82,-47.27],
  ['birgunj','Birgunj Dry Port','Nepal',27.02,84.86],
  ['greer','Inland Port Greer (IPG)','USA',34.93,-82.22],
  ['cikarang','Cikarang Dry Port','Indonesia',-6.29,107.19],
  ['yiwu','Yiwu (Suxi) International Hub Port','China',29.45,120.13],
  ['texas','Texas Terminal','USA',null,null],
  ['modjo','Modjo Dry Port','Ethiopia',8.58,39.12],
  ['madrid','Dry Port of Madrid (Coslada)','Spain',40.44,-3.56],
  ['bologna','Interporto Bologna','Italy',44.65,11.42],
].map(([id,name,country,lat,lon])=>({id,name,country,lat,lon}));

// Reference pins are approximate gateway locations. Connections come from the groups.
export const gateways = [
 ['Port of Tauranga','New Zealand',-37.65,176.18,'Tauranga'], ['Ports of Auckland','New Zealand',-36.84,174.78,'Auckland|Port of Auckland'],
 ['Port of Virginia','USA',36.91,-76.33,'Norfolk|Norfolk International Terminals|Hampton Roads'], ['Port of Charleston','USA',32.84,-79.95,'Charleston'], ['Port of Savannah','USA',32.12,-81.15,'Savannah'], ['Port Houston','USA',29.61,-95.01,'Houston|Port of Houston'], ['Port of Los Angeles','USA',33.74,-118.26,'Los Angeles'], ['Port of Long Beach','USA',33.75,-118.22,'Long Beach'],
 ['Port of Barcelona','Spain',41.34,2.16,'Barcelona'], ['Port of Valencia','Spain',39.45,-0.31,'Valencia|Valenciaport'], ['Port of Bilbao','Spain',43.35,-3.04,'Bilbao'], ['Port of Algeciras','Spain',36.13,-5.43,'Algeciras'], ['Port of Tarragona','Spain',41.10,1.23,'Tarragona'],
 ['Port of Mombasa','Kenya',-4.05,39.64,'Mombasa|Kilindini'], ['Port of Santos','Brazil',-23.96,-46.30,'Santos'], ['Port of Paranaguá','Brazil',-25.50,-48.52,'Paranaguá|Paranagua'],
 ['Kolkata Port','India',22.54,88.32,'Kolkata|Calcutta|Port of Kolkata|Syama Prasad Mookerjee Port'], ['Haldia Dock Complex','India',22.03,88.08,'Haldia|Port of Haldia'], ['Visakhapatnam Port','India',17.69,83.29,'Visakhapatnam|Vizag|Port of Visakhapatnam'],
 ['Port of Tanjung Priok','Indonesia',-6.10,106.88,'Tanjung Priok|Jakarta'], ['Port of Patimban','Indonesia',-6.25,107.90,'Patimban'],
 ['Ningbo–Zhoushan Port','China',29.94,121.85,'Ningbo|Zhoushan|Ningbo Zhoushan|Ningbo-Zhoushan|Port of Ningbo'], ['Port of Shanghai','China',30.62,122.07,'Shanghai|Yangshan'],
 ['Port of Djibouti','Djibouti',11.60,43.13,'Djibouti'], ['Doraleh Container Terminal','Djibouti',11.59,43.02,'Doraleh|Port of Doraleh'], ['Port of Berbera','Somalia',10.44,45.01,'Berbera'],
 ['Port of Ravenna','Italy',44.49,12.27,'Ravenna'], ['Port of La Spezia','Italy',44.10,9.85,'La Spezia'], ['Port of Genoa','Italy',44.40,8.91,'Genoa|Genova'], ['Port of Livorno','Italy',43.55,10.30,'Livorno'], ['Port of Trieste','Italy',45.63,13.76,'Trieste'], ['Port of Venice','Italy',45.45,12.25,'Venice|Venezia'],
].map(([name,country,lat,lon,aliases])=>({name,country,lat,lon,aliases:aliases.split('|')}));

export const transportModes=['Rail','Road','Inland waterway'];
export const modeCombinations={
  Rail:['Rail'],Road:['Road'],'Inland waterway':['Inland waterway'],
  'Rail + road':['Rail','Road'],
  'Rail + inland waterway':['Rail','Inland waterway'],
  'Road + inland waterway':['Road','Inland waterway'],
  'Rail + road + inland waterway':transportModes
};
export const modes=[...Object.keys(modeCombinations),'Unknown'];
export function connectionModes(value) {
  return Object.hasOwn(modeCombinations,value)?modeCombinations[value]:[];
}
export function reportedModes(item) {
  return transportModes.filter(mode=>item.gateways.some(port=>connectionModes(port.mode).includes(mode)));
}
export const distanceClasses=['Close','Mid-range','Distant','Unknown'];
export const bases=['Rail route','Road route','Water route','Combined route','Straight line','Unknown'];
export const directions=['Outside-in','Inside-out','Bi-directional','Unclear'];
export const normalizeDirection=value=>value==='Both'?'Bi-directional':value;
export const judgments=['Yes','No','Borderline','Unclear'];
export const fields=['Services','Advantages','Disadvantages'];
export const formatNumber=value=>new Intl.NumberFormat('en').format(value);
const tidy=value=>value.normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function gatewayInfo(name) {
  const key=tidy(name);
  return gateways.find(port=>[port.name,...port.aliases].some(alias=>tidy(alias)===key));
}
