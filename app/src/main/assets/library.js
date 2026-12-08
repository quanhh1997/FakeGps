// Local collection browser. Only the visible page is mounted in the DOM.
const libraryStates = {
  saved: { query: '', page: 1, size: 20, sort: 'recent', date: '' },
  history: { query: '', page: 1, size: 20, sort: 'recent', date: '' }
};
try {
  const prefs = JSON.parse(localStorage.libraryPrefs || '{}');
  for (const key of ['saved', 'history']) {
    if ([10, 20, 50].includes(prefs[key]?.size)) libraryStates[key].size = prefs[key].size;
    if (['recent', 'name', 'nameDesc'].includes(prefs[key]?.sort)) libraryStates[key].sort = prefs[key].sort;
  }
} catch (_) {}
let libraryTab = 'saved', librarySearchTimer, libraryUndo = null;
const libraryCache = {};
const librarySelectionCache = {};
const libraryCollator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });
function normalizePlace(text) {
  return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
}
function collectionKey(tabName) { return tabName === 'saved' ? 'saved' : 'history'; }
function placeKey(place) { return workIdentity(place); }
function collectionRows(key) {
  const raw = localStorage.getItem(key) || '[]';
  if (libraryCache[key]?.raw === raw) return libraryCache[key].rows;
  const rows = list(key).map((place, index) => ({
    place, index,
    text: normalizePlace(`${place.code||''} ${place.workDate||''} ${place.name} ${place.lat} ${place.lon} ${place.lat.toFixed(5)} ${place.lon.toFixed(5)}`)
  }));
  libraryCache[key] = { raw, rows };
  return rows;
}
function writeCollection(key, places) {
  try { localStorage.setItem(key, JSON.stringify(places)); return true; }
  catch (_) { toast('Bộ nhớ đã đầy. Hãy xóa bớt địa điểm; dữ liệu hiện có vẫn được giữ.'); return false; }
}
function record(key, place) {
  const places = list(key), old = places.find(p => placeKey(p) === placeKey(place));
  const next = [{ ...place, createdAt: old?.createdAt || Date.now(), updatedAt: Date.now() },
    ...places.filter(p => placeKey(p) !== placeKey(place))];
  // Favorites never silently drop old entries. History has an explicit rolling retention.
  const saved = writeCollection(key, key === 'history' ? next.slice(0, 1000) : next);
  if (saved && $('savedView').style.display === 'block' && collectionKey(libraryTab) === key) renderLibrary();
  return saved;
}
function tab(t) {
  clearTimeout(librarySearchTimer);
  $('explore').style.display = t === 'map' ? 'block' : 'none';
  $('savedView').style.display = t === 'map' ? 'none' : 'block';
  ['Map', 'Saved', 'History'].forEach(x => $('nav' + x).classList.toggle('selected', x.toLowerCase() === t));
  if (t === 'map') { setTimeout(() => map.invalidateSize(), 50); window.scrollTo(0, 0); return; }
  libraryTab = t;
  const state = libraryStates[t];
  $('savedView').innerHTML = `
    <div class="eyebrow">BỘ SƯU TẬP CỦA BẠN</div>
    <div class="row"><h2>${t === 'saved' ? 'Những nơi yêu thích' : 'Những nơi gần đây'}</h2><span class="collection-symbol">${t === 'saved' ? '♡' : '◷'}</span></div>
    <p class="library-description">${t === 'saved' ? 'Mọi điểm đến, luôn trong tầm tay.' : 'Quay lại một nơi chỉ với một chạm. Lưu 1.000 nơi gần nhất.'}</p>
    ${t === 'saved' ? '<div class="excel-actions"><button class="iconbutton" onclick="beginImport()">＋ Nhập Excel (.xlsx)</button><button class="iconbutton" onclick="exportExcel()">↗ Xuất Excel (.xlsx)</button></div><label class="date-filter">Ngày làm việc <select id="libraryDate"></select></label>' : ''}
    <div class="library-search"><span aria-hidden="true">⌕</span><input id="libraryQuery" type="search" placeholder="Tìm Code, tên, ngày hoặc tọa độ…" aria-label="Tìm trong ${t === 'saved' ? 'địa điểm đã lưu' : 'địa điểm gần đây'}" maxlength="200"><button id="clearLibraryQuery" aria-label="Xóa từ khóa">×</button></div>
    <div class="library-controls"><label>Sắp xếp <select id="librarySort"><option value="recent">Mới nhất</option><option value="name">Tên A → Z</option><option value="nameDesc">Tên Z → A</option></select></label><label>Mỗi trang <select id="librarySize"><option>10</option><option>20</option><option>50</option></select></label></div>
    <div id="libraryUndo" class="library-undo" hidden></div>
    <p id="libraryCount" class="library-count" role="status" aria-live="polite"></p>
    <div id="libraryPager" class="library-pager" aria-label="Phân trang"></div><div id="libraryItems"></div>`;
  if(t==='saved'){
    const dates=[...new Set(list('saved').map(p=>p.workDate||''))].sort((a,b)=>{const iso=x=>x.split('/').reverse().join('');return iso(a).localeCompare(iso(b));});
    $('libraryDate').innerHTML='<option value="">Tất cả các ngày</option>'+dates.filter(Boolean).map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join('');
    if(state.date&&!dates.includes(state.date))state.date='';
    $('libraryDate').value=state.date||'';
    $('libraryDate').onchange=()=>{state.date=$('libraryDate').value;state.page=1;renderLibrary();};
  }
  $('libraryQuery').value = state.query;
  $('librarySort').value = state.sort;
  $('librarySize').value = state.size;
  $('libraryQuery').addEventListener('input', event => {
    state.query = event.target.value; // Retain even if the tab changes before debounce finishes.
    clearTimeout(librarySearchTimer);
    if (!event.isComposing) librarySearchTimer = setTimeout(() => { state.page = 1; renderLibrary(); }, 150);
  });
  $('libraryQuery').addEventListener('compositionend', () => {
    clearTimeout(librarySearchTimer);
    librarySearchTimer = setTimeout(() => { state.page = 1; renderLibrary(); }, 150);
  });
  $('clearLibraryQuery').onclick = clearLibrarySearch;
  $('librarySort').onchange = () => { state.sort = $('librarySort').value; state.page = 1; saveLibraryPrefs(); renderLibrary(); };
  $('librarySize').onchange = () => { state.size = Number($('librarySize').value); state.page = 1; saveLibraryPrefs(); renderLibrary(); };
  renderLibrary(); window.scrollTo(0, 0);
}
function saveLibraryPrefs() {
  try { localStorage.libraryPrefs = JSON.stringify(libraryStates); } catch (_) {}
}
function clearLibrarySearch() {
  clearTimeout(librarySearchTimer);
  libraryStates[libraryTab].query = '';libraryStates[libraryTab].date='';if($('libraryDate'))$('libraryDate').value=''; libraryStates[libraryTab].page = 1;
  $('libraryQuery').value = ''; renderLibrary(); $('libraryQuery').focus();
}
function renderLibrary() {
  clearTimeout(librarySearchTimer);
  const key = collectionKey(libraryTab), state = libraryStates[libraryTab];
  const all = collectionRows(key), terms = normalizePlace(state.query.trim()).split(/\s+/).filter(Boolean);
  const queryKey = terms.join(' ')+'|'+(state.date||''), cached = librarySelectionCache[key];
  let rows;
  if (cached?.all === all && cached.query === queryKey && cached.sort === state.sort) {
    rows = cached.rows;
  } else {
    rows = all.filter(row => (!state.date||row.place.workDate===state.date)&&terms.every(term=>row.text.includes(term)));
    if (state.sort !== 'recent') rows.sort((a, b) => {
      const comparison = libraryCollator.compare(a.place.name, b.place.name);
      return (state.sort === 'nameDesc' ? -comparison : comparison) || a.index - b.index;
    });
    librarySelectionCache[key] = { all, query: queryKey, sort: state.sort, rows };
  }
  const pages = Math.max(1, Math.ceil(rows.length / state.size));
  state.page = Math.max(1, Math.min(state.page, pages));
  const start = (state.page - 1) * state.size;
  $('clearLibraryQuery').hidden = !state.query;
  $('libraryCount').textContent = rows.length
    ? `${start + 1}–${Math.min(start + state.size, rows.length)} / ${rows.length} địa điểm${terms.length ? ` · trong ${all.length} mục` : ''}`
    : terms.length ? `Không tìm thấy trong ${all.length} địa điểm` : 'Chưa có địa điểm nào';
  const items = $('libraryItems'); items.replaceChildren();
  if (!rows.length) {
    items.innerHTML = `<div class="library-empty"><span>${(terms.length||state.date) ? '⌕' : '♡'}</span><h3>${(terms.length||state.date) ? 'Chưa thấy nơi bạn tìm' : 'Bắt đầu bộ sưu tập của bạn'}</h3><p>${(terms.length||state.date) ? 'Thử tên không dấu, một phần địa chỉ hoặc tọa độ.' : 'Chọn một điểm trên bản đồ và lưu lại, hoặc bắt đầu một phiên giả lập.'}</p><button class="iconbutton" id="libraryEmptyAction">${(terms.length||state.date) ? 'Xóa bộ lọc' : 'Khám phá bản đồ'}</button></div>`;
    $('libraryEmptyAction').onclick = (terms.length||state.date) ? clearLibrarySearch : () => tab('map');
  }
  for (const { place, index } of rows.slice(start, start + state.size)) {
    const row = document.createElement('div'); row.className = 'place-card';
    const open = document.createElement('button'); open.className = 'place-open';
    const icon = document.createElement('span'); icon.className = 'place-icon'; icon.textContent = key === 'saved' ? '♡' : '◷';
    const text = document.createElement('span'); text.className = 'place-details';
    const name = document.createElement('strong'); name.textContent = displayPlace(place);
    const coords = document.createElement('small'); coords.textContent = `${place.lat.toFixed(5)}, ${place.lon.toFixed(5)}`;
    const date=document.createElement('small');date.textContent=place.workDate||'Chưa có ngày làm việc';text.append(name,date, coords); open.append(icon, text); open.onclick = () => openPlace(libraryTab, index);
    const remove = document.createElement('button'); remove.className = 'place-remove'; remove.textContent = '×'; remove.setAttribute('aria-label', `Xóa ${place.name}`);
    remove.onclick = () => confirmRemovePlace(key, place);
    row.append(open);
    if(key==='saved'){const edit=document.createElement('button');edit.className='place-remove';edit.textContent='✎';edit.setAttribute('aria-label','Sửa '+displayPlace(place));edit.onclick=()=>editPlace(place);row.append(edit);}
    row.append(remove); items.append(row);
  }
  const pager = $('libraryPager'); pager.replaceChildren();
  if (pages > 1) {
    const addButton = (label, page, disabled, title) => {
      const b = document.createElement('button'); b.textContent = label; b.disabled = disabled;
      b.setAttribute('aria-label', title); b.onclick = () => { state.page = page; renderLibrary(); $('libraryCount').scrollIntoView({ block: 'start' }); }; pager.append(b);
    };
    addButton('«', 1, state.page === 1, 'Trang đầu');
    addButton('‹', state.page - 1, state.page === 1, 'Trang trước');
    const label = document.createElement('label'); label.textContent = 'Trang ';
    const input = document.createElement('input'); input.id = 'libraryPage'; input.type = 'number'; input.inputMode = 'numeric'; input.min = 1; input.max = pages; input.value = state.page; input.setAttribute('aria-label', 'Đến trang');
    const go = () => { const page = Number(input.value); if (!Number.isInteger(page) || page < 1 || page > pages) { input.value = state.page; toast(`Nhập trang từ 1 đến ${pages}.`); return; } state.page = page; renderLibrary(); $('libraryCount').scrollIntoView({ block: 'start' }); };
    input.onchange = go; input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
    label.append(input, document.createTextNode(` / ${pages}`)); pager.append(label);
    addButton('›', state.page + 1, state.page === pages, 'Trang sau');
    addButton('»', pages, state.page === pages, 'Trang cuối');
  }
  renderUndo();
}
function openPlace(t, index) {
  const place = list(collectionKey(t))[index];
  if (!place) { toast('Địa điểm không còn tồn tại.'); return; }
  tab('map'); pick(place.lat, place.lon, place.name);point={...place};localStorage.point=JSON.stringify(point);$('place').textContent=displayPlace(place);
}
function removePlace(t, index) {
  const key = collectionKey(t), place = list(key)[index];
  if (place) confirmRemovePlace(key, place);
}
function confirmRemovePlace(key, place) {
  modal(`<h2>Xóa địa điểm?</h2><p><b>${esc(place.name)}</b> sẽ được xóa khỏi ${key === 'saved' ? 'mục đã lưu' : 'lịch sử'}. Bạn có thể hoàn tác ngay sau đó.</p><button id="confirmPlaceDelete" class="primary">Xóa địa điểm</button>`);
  $('confirmPlaceDelete').onclick = () => {
    const places = list(key), index = places.findIndex(p => placeKey(p) === placeKey(place));
    if (index < 0) { $('dialog').close(); renderLibrary(); return; }
    const deleted = places.splice(index, 1)[0];
    if (!writeCollection(key, places)) return;
    libraryUndo = { key, place: deleted, index }; $('dialog').close(); renderLibrary();
  };
}
function renderUndo() {
  const box = $('libraryUndo'); box.replaceChildren(); box.hidden = !libraryUndo;
  if (!libraryUndo) return;
  const text = document.createElement('span'); text.textContent = `Đã xóa “${libraryUndo.place.name}”`;
  const button = document.createElement('button'); button.textContent = 'Hoàn tác';
  button.onclick = () => {
    const { key, place, index } = libraryUndo, places = list(key);
    if (places.some(p => placeKey(p) === placeKey(place))) { libraryUndo = null; renderLibrary(); return; }
    places.splice(Math.min(index, places.length, key === 'history' ? 999 : places.length), 0, place);
    if (writeCollection(key, key === 'history' ? places.slice(0, 1000) : places)) { libraryUndo = null; renderLibrary(); }
  };
  box.append(text, button);
}
