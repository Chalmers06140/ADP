import {showForm} from './form.js';
import {showDashboard} from './dashboard.js';
import {showTa} from './ta.js';
const root=document.querySelector('#content');
try {
  const path=location.pathname.replace(/\/$/,'');
  if (['/ta','/ADP/ta'].includes(path)) await showTa(root);
  else if (['/results','/ADP/dashboard'].includes(path)) await showDashboard(root);
  else await showForm(root);
} catch(error) {
  const notice=document.createElement('p');notice.className='notice error';notice.textContent=error.message;root.replaceChildren(notice);
}
