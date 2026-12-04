import {showForm} from './form.js';
import {showDashboard} from './dashboard.js';
const root=document.querySelector('#content');
try {
  if (location.pathname.replace(/\/$/,'')==='/dashboard') await showDashboard(root);
  else await showForm(root);
} catch(error) {
  const notice=document.createElement('p');notice.className='notice error';notice.textContent=error.message;root.replaceChildren(notice);
}
