import {showForm} from './form.js';
import {showDashboard} from './dashboard.js';
const root=document.querySelector('#content');
try {
  const path=location.pathname.replace(/\/$/,'');
  if (path==='/dashboard') await showDashboard(root,{admin:true});
  else if (['/results','/ADP/dashboard'].includes(path)) await showDashboard(root);
  else await showForm(root);
} catch(error) {
  const notice=document.createElement('p');notice.className='notice error';notice.textContent=error.message;root.replaceChildren(notice);
}
