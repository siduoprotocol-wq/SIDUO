(()=>{'use strict';
  if(location.origin!=='https://siduoprotocol.com'||new URLSearchParams(location.search).get('entry')!=='login')return;
  const access=document.getElementById('memberAccess'),sign=document.getElementById('signIn'),sheet=sign?.querySelector('details.entry-disclosure');
  if(!access||!sign||!sheet)return;
  // Open before the deferred authentication controller can reveal memberAccess.
  // Wallet app returns from the page cache stay on the same compact picker.
  sheet.open=true;
  window.addEventListener('pageshow',()=>{if(!sign.hidden)sheet.open=true;});
})();
