import {api,privateDashboardUrl,status,taSession,setTaSession,title} from './ui.js';
import {showDashboard} from './dashboard.js';

export async function showTa(root) {
  async function enter() {
    await showDashboard(root,{admin:true});
    const foot=document.querySelector('#footer-link');
    foot.textContent='Sign out';
    foot.href=privateDashboardUrl;
    foot.onclick=()=>{
      setTaSession(null);
    };
  }
  if (taSession()) {
    try {await enter();return;}
    catch (error) {if (error.status!==401) throw error;}
  }
  root.innerHTML=title('TA sign-in','Enter the seminar password to manage submissions and theme groupings.')+
    '<form class="panel inner stack ta-login" method="post"><label class="field">TA password<input name="password" type="password" required maxlength="256" autocomplete="current-password"></label><div><button class="btn primary" type="submit">Sign in</button></div><p class="status" role="status"></p></form>';
  const form=root.querySelector('form');
  const submit=form.querySelector('button');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    submit.disabled=true;
    const input=form.elements.password;
    try {
      const session=await api('/api/ta/login',{password:input.value});
      input.value='';
      setTaSession(session.token);
      await enter();
    } catch (error) {
      status(form.querySelector('.status'),error.message,true);
      input.focus();
    } finally {submit.disabled=false;}
  });
}
