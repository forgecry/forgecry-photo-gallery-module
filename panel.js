/* Photo Gallery — ForgeCry module
 * Native tab in the Tools overlay. Grid/masonry, lightbox with keyboard nav,
 * metadata, zoom/pan, tag+search filtering, sort, drag-to-reorder, copy actions,
 * empty-state, dark neon aesthetic, persisted state.
 */
(function () {
  'use strict';

  var MODULE_ID = 'photo-gallery';
  var store = ForgeModules.store(MODULE_ID);
  var accent = (ForgeModules.ui && ForgeModules.ui.accent) ? ForgeModules.ui.accent() : '#39e0ff';

  // ---- state --------------------------------------------------------------
  var state = {
    items: [],            // {id,name,path,src,w,h,size,date,tags:[]}
    order: [],            // array of ids (drag-to-reorder)
    layout: 'grid',       // 'grid' | 'masonry'
    sort: 'date',         // 'name' | 'date' | 'size'
    dir: 'desc',          // 'asc' | 'desc'
    query: '',
    tag: '',              // active tag filter ('' = all)
  };

  function loadState() {
    return store.get().then(function (saved) {
      if (saved && typeof saved === 'object') {
        ['layout', 'sort', 'dir', 'query', 'tag'].forEach(function (k) {
          if (saved[k] != null) state[k] = saved[k];
        });
        if (Array.isArray(saved.items)) state.items = saved.items;
        if (Array.isArray(saved.order)) state.order = saved.order;
      }
    }).catch(function () {});
  }
  var saveTimer = null;
  function persist() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      store.set({
        items: state.items, order: state.order, layout: state.layout,
        sort: state.sort, dir: state.dir, query: state.query, tag: state.tag
      });
    }, 250);
  }

  // ---- helpers ------------------------------------------------------------
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'style') n.style.cssText = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function fmtBytes(b) {
    if (b == null) return '—';
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    return (b / 1048576).toFixed(1) + ' MB';
  }
  function fmtDate(d) {
    if (!d) return '—';
    try { return new Date(d).toLocaleString(); } catch (e) { return '—'; }
  }
  function uid() { return 'img_' + Math.random().toString(36).slice(2, 9); }

  function orderedItems() {
    var byId = {};
    state.items.forEach(function (it) { byId[it.id] = it; });
    var seq = state.order.filter(function (id) { return byId[id]; });
    state.items.forEach(function (it) { if (seq.indexOf(it.id) < 0) seq.push(it.id); });
    return seq.map(function (id) { return byId[id]; });
  }

  function allTags() {
    var set = {};
    state.items.forEach(function (it) { (it.tags || []).forEach(function (t) { set[t] = 1; }); });
    return Object.keys(set).sort();
  }

  function visibleItems() {
    var q = state.query.trim().toLowerCase();
    var list = orderedItems().filter(function (it) {
      if (state.tag && (it.tags || []).indexOf(state.tag) < 0) return false;
      if (q) {
        var hay = (it.name + ' ' + (it.path || '') + ' ' + (it.tags || []).join(' ')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var mul = state.dir === 'asc' ? 1 : -1;
    list.sort(function (a, b) {
      var r;
      if (state.sort === 'name') r = (a.name || '').localeCompare(b.name || '');
      else if (state.sort === 'size') r = (a.size || 0) - (b.size || 0);
      else r = (a.date || 0) - (b.date || 0);
      return r * mul;
    });
    return list;
  }

  // ---- lightbox -----------------------------------------------------------
  var lightbox = { open: false, index: 0, list: [], zoom: 1, px: 0, py: 0, node: null };

  function openLightbox(list, index) {
    lightbox.list = list; lightbox.index = index; lightbox.open = true;
    lightbox.zoom = 1; lightbox.px = 0; lightbox.py = 0;
    renderLightbox();
  }
  function closeLightbox() {
    lightbox.open = false;
    if (lightbox.node) { lightbox.node.remove(); lightbox.node = null; }
    document.removeEventListener('keydown', lbKey);
  }
  function lbStep(d) {
    var n = lightbox.list.length; if (!n) return;
    lightbox.index = (lightbox.index + d + n) % n;
    lightbox.zoom = 1; lightbox.px = 0; lightbox.py = 0;
    renderLightbox();
  }
  function lbKey(e) {
    if (!lightbox.open) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowRight') lbStep(1);
    else if (e.key === 'ArrowLeft') lbStep(-1);
    else if (e.key === '+' || e.key === '=') { lightbox.zoom = Math.min(6, lightbox.zoom * 1.25); applyZoom(); }
    else if (e.key === '-') { lightbox.zoom = Math.max(1, lightbox.zoom / 1.25); if (lightbox.zoom === 1){lightbox.px=0;lightbox.py=0;} applyZoom(); }
    else if (e.key === '0') { lightbox.zoom = 1; lightbox.px = 0; lightbox.py = 0; applyZoom(); }
  }
  var lbImg = null;
  function applyZoom() {
    if (!lbImg) return;
    lbImg.style.transform = 'translate(' + lightbox.px + 'px,' + lightbox.py + 'px) scale(' + lightbox.zoom + ')';
    lbImg.style.cursor = lightbox.zoom > 1 ? 'grab' : 'zoom-in';
  }
  function renderLightbox() {
    if (lightbox.node) lightbox.node.remove();
    var it = lightbox.list[lightbox.index];
    if (!it) return;
    lbImg = el('img', { src: it.src, style: 'max-width:88vw;max-height:82vh;transition:transform .12s ease;transform-origin:center;user-select:none;-webkit-user-drag:none;border-radius:6px;box-shadow:0 0 40px ' + accent + '55;' });
    var counter = (lightbox.index + 1) + ' / ' + lightbox.list.length;
    var meta = el('div', { style: 'position:absolute;bottom:18px;left:50%;transform:translateX(-50%);background:rgba(10,14,20,.82);border:1px solid ' + accent + '44;border-radius:8px;padding:8px 14px;font:12px system-ui;color:#cfe;display:flex;gap:16px;backdrop-filter:blur(6px);' }, [
      el('span', {}, [it.name]),
      el('span', { style: 'opacity:.7' }, [(it.w && it.h) ? (it.w + '×' + it.h) : '—']),
      el('span', { style: 'opacity:.7' }, [fmtBytes(it.size)]),
      el('span', { style: 'opacity:.7' }, [counter]),
    ]);
    function navBtn(txt, d) {
      return el('button', { style: 'position:absolute;top:50%;transform:translateY(-50%);' + (d < 0 ? 'left:14px' : 'right:14px') + ';width:44px;height:44px;border-radius:50%;border:1px solid ' + accent + '55;background:rgba(10,14,20,.7);color:' + accent + ';font-size:20px;cursor:pointer;', onclick: function (e) { e.stopPropagation(); lbStep(d); } }, [txt]);
    }
    var closeBtn = el('button', { style: 'position:absolute;top:14px;right:16px;width:38px;height:38px;border-radius:50%;border:1px solid ' + accent + '55;background:rgba(10,14,20,.7);color:' + accent + ';font-size:18px;cursor:pointer;', onclick: closeLightbox }, ['✕']);

    var overlay = el('div', { style: 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%, rgba(6,10,16,.86), rgba(2,4,8,.96));' });
    // zoom & pan
    lbImg.addEventListener('click', function (e) { e.stopPropagation(); if (lightbox.zoom === 1) { lightbox.zoom = 2.2; applyZoom(); } });
    lbImg.addEventListener('wheel', function (e) { e.preventDefault(); var f = e.deltaY < 0 ? 1.15 : 1 / 1.15; lightbox.zoom = Math.min(6, Math.max(1, lightbox.zoom * f)); if (lightbox.zoom === 1){lightbox.px=0;lightbox.py=0;} applyZoom(); });
    var drag = null;
    lbImg.addEventListener('mousedown', function (e) { if (lightbox.zoom > 1) { drag = { x: e.clientX, y: e.clientY, px: lightbox.px, py: lightbox.py }; lbImg.style.cursor = 'grabbing'; e.preventDefault(); } });
    window.addEventListener('mousemove', function (e) { if (drag) { lightbox.px = drag.px + (e.clientX - drag.x); lightbox.py = drag.py + (e.clientY - drag.y); applyZoom(); } });
    window.addEventListener('mouseup', function () { if (drag) { drag = null; lbImg.style.cursor = 'grab'; } });

    overlay.addEventListener('click', closeLightbox);
    var stage = el('div', { style: 'position:relative;display:flex;align-items:center;justify-content:center;', onclick: function (e) { e.stopPropagation(); } }, [lbImg]);
    overlay.appendChild(stage);
    overlay.appendChild(navBtn('‹', -1));
    overlay.appendChild(navBtn('›', 1));
    overlay.appendChild(meta);
    overlay.appendChild(closeBtn);
    document.body.appendChild(overlay);
    lightbox.node = overlay;
    applyZoom();
    document.addEventListener('keydown', lbKey);
  }

  // ---- toast --------------------------------------------------------------
  function toast(msg) {
    var t = el('div', { style: 'position:fixed;bottom:26px;left:50%;transform:translateX(-50%);z-index:100000;background:rgba(10,16,22,.95);border:1px solid ' + accent + '66;color:' + accent + ';padding:9px 16px;border-radius:8px;font:12px system-ui;box-shadow:0 0 24px ' + accent + '44;' }, [msg]);
    document.body.appendChild(t);
    setTimeout(function () { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(function () { t.remove(); }, 320); }, 1400);
  }
  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { toast('Path copied'); }).catch(function () { toast('Copy failed'); });
    else toast('Clipboard unavailable');
  }
  function copyImage(it) {
    if (!navigator.clipboard || !window.ClipboardItem) { toast('Image copy unsupported'); return; }
    fetch(it.src).then(function (r) { return r.blob(); }).then(function (blob) {
      return navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
    }).then(function () { toast('Image copied'); }).catch(function () { toast('Image copy failed'); });
  }

  // ---- ingestion ----------------------------------------------------------
  function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList).filter(function (f) { return /^image\//.test(f.type); });
    var pending = files.length;
    if (!pending) return;
    files.forEach(function (f) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        var src = ev.target.result;
        var img = new Image();
        img.onload = function () {
          var item = { id: uid(), name: f.name, path: f.name, src: src, w: img.naturalWidth, h: img.naturalHeight, size: f.size, date: f.lastModified || Date.now(), tags: [] };
          state.items.push(item); state.order.push(item.id);
          if (--pending === 0) { persist(); render(); }
        };
        img.onerror = function () { if (--pending === 0) { persist(); render(); } };
        img.src = src;
      };
      reader.onerror = function () { if (--pending === 0) { persist(); render(); } };
      reader.readAsDataURL(f);
    });
  }

  // ---- card ---------------------------------------------------------------
  function makeCard(it, list, idx) {
    var img = el('img', { src: it.src, loading: 'lazy', style: 'width:100%;display:block;border-radius:6px;' + (state.layout === 'grid' ? 'height:150px;object-fit:cover;' : 'height:auto;') });
    var overlay = el('div', { style: 'position:absolute;inset:0;border-radius:6px;background:linear-gradient(to top, rgba(4,8,12,.82) 0%, rgba(4,8,12,0) 42%);opacity:0;transition:opacity .18s;display:flex;flex-direction:column;justify-content:flex-end;padding:8px;' });
    var name = el('div', { style: 'font:600 11px system-ui;color:#dff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' }, [it.name]);
    var sub = el('div', { style: 'font:10px system-ui;color:' + accent + ';opacity:.85;' }, [((it.w && it.h) ? it.w + '×' + it.h + '  ·  ' : '') + fmtBytes(it.size)]);
    var actions = el('div', { style: 'display:flex;gap:6px;margin-top:6px;' });
    function actBtn(label, title, fn) {
      return el('button', { title: title, style: 'flex:1;font:10px system-ui;padding:4px 0;border-radius:5px;border:1px solid ' + accent + '55;background:rgba(10,16,22,.7);color:' + accent + ';cursor:pointer;', onclick: function (e) { e.stopPropagation(); fn(); } }, [label]);
    }
    actions.appendChild(actBtn('Path', 'Copy file path', function () { copyText(it.path || it.name); }));
    actions.appendChild(actBtn('Copy', 'Copy image', function () { copyImage(it); }));
    actions.appendChild(actBtn('Tag', 'Add tag', function () {
      var t = prompt('Add tag to ' + it.name); if (t) { t = t.trim(); if (t && (it.tags || []).indexOf(t) < 0) { it.tags = it.tags || []; it.tags.push(t); persist(); render(); } }
    }));
    actions.appendChild(actBtn('Del', 'Remove', function () {
      state.items = state.items.filter(function (x) { return x.id !== it.id; });
      state.order = state.order.filter(function (x) { return x !== it.id; });
      persist(); render();
    }));
    overlay.appendChild(name); overlay.appendChild(sub); overlay.appendChild(actions);

    var tagRow = null;
    if ((it.tags || []).length) {
      tagRow = el('div', { style: 'position:absolute;top:6px;left:6px;display:flex;gap:4px;flex-wrap:wrap;max-width:80%;' });
      it.tags.forEach(function (t) { tagRow.appendChild(el('span', { style: 'font:9px system-ui;background:' + accent + 'cc;color:#04121a;padding:2px 6px;border-radius:10px;font-weight:700;' }, [t])); });
    }

    var card = el('div', {
      draggable: 'true',
      'data-id': it.id,
      style: 'position:relative;border-radius:6px;overflow:hidden;cursor:zoom-in;background:#0a0f16;border:1px solid ' + accent + '22;transition:border-color .18s,box-shadow .18s;' + (state.layout === 'masonry' ? 'break-inside:avoid;margin-bottom:10px;' : ''),
      onmouseenter: function () { card.style.borderColor = accent + '99'; card.style.boxShadow = '0 0 18px ' + accent + '33'; overlay.style.opacity = '1'; },
      onmouseleave: function () { card.style.borderColor = accent + '22'; card.style.boxShadow = 'none'; overlay.style.opacity = '0'; },
      onclick: function () { openLightbox(list, idx); }
    }, [img, tagRow, overlay]);

    // drag-to-reorder
    card.addEventListener('dragstart', function (e) { e.dataTransfer.setData('text/plain', it.id); e.dataTransfer.effectAllowed = 'move'; card.style.opacity = '.4'; });
    card.addEventListener('dragend', function () { card.style.opacity = '1'; });
    card.addEventListener('dragover', function (e) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; card.style.outline = '2px dashed ' + accent; });
    card.addEventListener('dragleave', function () { card.style.outline = 'none'; });
    card.addEventListener('drop', function (e) {
      e.preventDefault(); card.style.outline = 'none';
      var srcId = e.dataTransfer.getData('text/plain');
      if (!srcId || srcId === it.id) return;
      var ord = orderedItems().map(function (x) { return x.id; });
      var from = ord.indexOf(srcId), to = ord.indexOf(it.id);
      if (from < 0 || to < 0) return;
      ord.splice(to, 0, ord.splice(from, 1)[0]);
      state.order = ord; persist(); render();
    });
    return card;
  }

  // ---- main render --------------------------------------------------------
  var root = null;
  function render() {
    if (!root) return;
    root.innerHTML = '';
    var U = ForgeModules.ui || {};

    // toolbar
    var bar = el('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:14px;' });

    var search = el('input', { type: 'search', placeholder: 'Search name, path, tag…', value: state.query, style: 'flex:1;min-width:180px;padding:8px 12px;border-radius:8px;border:1px solid ' + accent + '44;background:#080d13;color:#dff;font:13px system-ui;', oninput: function (e) { state.query = e.target.value; persist(); renderGridOnly(); } });
    bar.appendChild(search);

    function seg(label, active, fn) {
      return el('button', { style: 'padding:7px 12px;border-radius:8px;border:1px solid ' + accent + (active ? 'cc' : '33') + ';background:' + (active ? accent + '22' : '#080d13') + ';color:' + (active ? accent : '#8aa') + ';font:12px system-ui;cursor:pointer;', onclick: fn }, [label]);
    }
    bar.appendChild(seg('Grid', state.layout === 'grid', function () { state.layout = 'grid'; persist(); render(); }));
    bar.appendChild(seg('Masonry', state.layout === 'masonry', function () { state.layout = 'masonry'; persist(); render(); }));

    var sortSel = el('select', { style: 'padding:7px 10px;border-radius:8px;border:1px solid ' + accent + '44;background:#080d13;color:#dff;font:12px system-ui;cursor:pointer;', onchange: function (e) { state.sort = e.target.value; persist(); renderGridOnly(); } });
    [['date', 'Date'], ['name', 'Name'], ['size', 'Size']].forEach(function (o) { var opt = el('option', { value: o[0] }, [o[1]]); if (state.sort === o[0]) opt.selected = true; sortSel.appendChild(opt); });
    bar.appendChild(sortSel);
    bar.appendChild(seg(state.dir === 'asc' ? '↑' : '↓', true, function () { state.dir = state.dir === 'asc' ? 'desc' : 'asc'; persist(); render(); }));

    var addBtn = el('button', { style: 'padding:7px 14px;border-radius:8px;border:1px solid ' + accent + ';background:' + accent + ';color:#04121a;font:700 12px system-ui;cursor:pointer;', onclick: function () { fileInput.click(); } }, ['+ Add']);
    var fileInput = el('input', { type: 'file', accept: 'image/*', multiple: 'true', style: 'display:none;', onchange: function (e) { addFiles(e.target.files); e.target.value = ''; } });
    bar.appendChild(addBtn); bar.appendChild(fileInput);
    root.appendChild(bar);

    // tag chips
    var tags = allTags();
    if (tags.length) {
      var chips = el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;' });
      function chip(label, val) {
        var active = state.tag === val;
        return el('button', { style: 'font:11px system-ui;padding:4px 10px;border-radius:12px;cursor:pointer;border:1px solid ' + accent + (active ? 'cc' : '33') + ';background:' + (active ? accent + 'cc' : '#080d13') + ';color:' + (active ? '#04121a' : '#9bd') + ';font-weight:' + (active ? 700 : 400) + ';', onclick: function () { state.tag = active ? '' : val; persist(); render(); } }, [label]);
      }
      chips.appendChild(chip('All', ''));
      tags.forEach(function (t) { chips.appendChild(chip(t, t)); });
      root.appendChild(chips);
    }

    // grid container
    var gridWrap = el('div', { id: 'pg-grid-wrap' });
    root.appendChild(gridWrap);
    renderGridInto(gridWrap);

    // whole-panel drop zone for adding images
    root.addEventListener('dragover', function (e) { if (e.dataTransfer && e.dataTransfer.types && e.dataTransfer.types.indexOf('Files') >= 0) { e.preventDefault(); } });
    root.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } });
  }

  function renderGridOnly() {
    var wrap = document.getElementById('pg-grid-wrap');
    if (wrap) renderGridInto(wrap);
  }

  function renderGridInto(wrap) {
    wrap.innerHTML = '';
    var list = visibleItems();
    var count = el('div', { style: 'font:11px system-ui;color:#7a94a8;margin-bottom:10px;' }, [list.length + ' of ' + state.items.length + ' image' + (state.items.length === 1 ? '' : 's')]);
    wrap.appendChild(count);

    if (!list.length) {
      var emptyMsg = state.items.length ? 'No images match your filters.' : 'No images yet.';
      var sub = state.items.length ? 'Try clearing the search or tag filter.' : 'Drop images here or click “+ Add” to build your gallery.';
      var empty = el('div', { style: 'text-align:center;padding:60px 20px;border:2px dashed ' + accent + '33;border-radius:12px;color:#7a94a8;background:radial-gradient(circle at 50% 30%, ' + accent + '0a, transparent 70%);' }, [
        el('div', { style: 'font-size:42px;margin-bottom:10px;opacity:.5;' }, ['🖼']),
        el('div', { style: 'font:600 15px system-ui;color:#bcd;margin-bottom:6px;' }, [emptyMsg]),
        el('div', { style: 'font:12px system-ui;' }, [sub])
      ]);
      wrap.appendChild(empty);
      return;
    }

    var grid = el('div', {});
    if (state.layout === 'grid') grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;';
    else grid.style.cssText = 'column-width:180px;column-gap:10px;';
    list.forEach(function (it, i) { grid.appendChild(makeCard(it, list, i)); });
    wrap.appendChild(grid);
  }

  // ---- mount --------------------------------------------------------------
  ForgeModules.addToolsTab('photo-gallery', 'Gallery', function (body) {
    root = el('div', { style: 'padding:4px 2px;' });
    body.appendChild(root);
    loadState().then(function () { render(); });
  });

  ForgeModules.onTeardown && ForgeModules.onTeardown(MODULE_ID, function () {
    closeLightbox();
    if (saveTimer) clearTimeout(saveTimer);
  });
})();
