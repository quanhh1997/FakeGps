const addressForm=document.querySelector('form.search'),originalAddressParent=addressForm.parentElement;
function updateCompact(){const compact=innerHeight<=650||innerWidth<=440;document.body.classList.toggle('compact',compact);const header=document.querySelector('header');if(compact)header.insertBefore(addressForm,header.lastElementChild);else originalAddressParent.insertBefore(addressForm,$('map'));setTimeout(()=>map.invalidateSize(),0);}
window.addEventListener('resize',updateCompact);updateCompact();
