let realLocating=false;
function syncRealLocationControls() {
  $('realLocation').disabled=active;
  $('realLocation').textContent=realLocating?'× Hủy định vị':'◎ Vị trí thật';
  $('start').disabled=realLocating;
}
function finishRealLocation() {
  realLocating=false;
  syncRealLocationControls();
}
function locateReal() {
  if(active){toast('Dừng giả lập trước khi định vị thật.');return;}
  if(realLocating){Android.cancelRealLocation();finishRealLocation();$('realLocationStatus').textContent='Đã hủy định vị.';return;}
  realLocating=true;syncRealLocationControls();
  $('realLocationStatus').textContent='Đang lấy vị trí mới từ thiết bị… Có thể mất tối đa 30 giây.';
  Android.currentLocation();
}
function realLocationResult(raw) {
  if(!realLocating)return;
  let location;try{location=JSON.parse(raw)}catch(_){realLocationError('Không đọc được vị trí thật.');return;}
  if(active){realLocationError('Phiên giả lập đang chạy; đã bỏ qua kết quả định vị thật.');return;}
  finishRealLocation();tab('map');
  if(pick(location.lat,location.lon,'Vị trí thật của bạn')){
    $('realLocationStatus').textContent=`Vừa định vị · Độ chính xác do thiết bị báo: khoảng ${Math.ceil(location.accuracy)} m`;
    toast('Đã đưa bản đồ về vị trí thật.');
  }
}
function realLocationError(message) {
  finishRealLocation();$('realLocationStatus').textContent=message;toast(message);
}
