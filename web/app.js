// 校园二手交易系统 —— 前端逻辑（原生 JS，无框架）

const APP_VERSION = '2026-11-27.3';

const state = {
  user: null,
  sid: sessionStorage.getItem("campus_sid") || "",
  publishImage: '',
  screen: 'browse',
  categories: [],
  filters: { keyword: '', category: '', min: '', max: '', sort: 'latest', page: 1 },
  detail: null,
  sellerTab: 'items',
  audit: [],
  auditIndex: -1,
  reports: [],
  reportIndex: -1,
  logTarget: ''
};

const $ = (selector) => document.querySelector(selector);
const esc = (text) => String(text == null ? '' : text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// 注册表单不保留输入：切换页签、刷新、从缓存恢复时都清空。
function resetRegisterForm() {
  const form = document.querySelector('#register-form');
  if (form) {
    form.reset();
    resetPasswordToggles(form);
  }
}

// 滚动条宽度与顶栏补偿：可滚动页面显示滚动条，按钮位置保持不变。
function measureScrollbarWidth() {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:absolute;top:-9999px;left:-9999px;width:100px;height:100px;overflow:scroll';
  document.body.appendChild(probe);
  const width = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return width || 15;
}

function syncScrollbarGutter() {
  const html = document.documentElement;
  if (!html.style.getPropertyValue('--sbw')) {
    html.style.setProperty('--sbw', measureScrollbarWidth() + 'px');
  }
  const scrollable = html.scrollHeight > html.clientHeight + 1;
  html.classList.toggle('no-scrollbar', !scrollable);
}

window.addEventListener('resize', syncScrollbarGutter);

// 会话号按标签页保存在 sessionStorage，多个标签页可登录不同账号。
function clearSession() {
  state.sid = '';
  sessionStorage.removeItem('campus_sid');
}

// ---------------------------------------------------------------- 基础

async function api(path, options = {}) {
  const init = { method: options.method || 'GET', headers: {} };
  if (state.sid) {
    init.headers['X-Session'] = state.sid;
  }
  if (options.body) {
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init.body = new URLSearchParams(options.body).toString();
  }
  let response;
  try {
    response = await fetch(path, init);
  } catch (networkError) {
    throw new Error('无法连接服务器，请确认服务已启动');
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error('服务返回了无法解析的内容');
  }
  if (!payload.ok) {
    if (response.status === 401) {
      clearSession();
      showLogin();
    }
    throw new Error(payload.error || '请求失败');
  }
  return payload.data;
}

let toastTimer = null;
function toast(message, isError = false) {
  const node = $('#toast');
  node.textContent = message;
  node.className = 'toast' +
    (isError === true ? ' error' : isError === 'info' ? ' info' : '');
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 2800);
}

function openModal(html, onMount) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-backdrop"><div class="modal">${html}</div></div>`;
  root.querySelector('.modal-backdrop').addEventListener('click', (event) => {
    if (event.target.classList.contains('modal-backdrop')) closeModal();
  });
  if (onMount) onMount(root.querySelector('.modal'));
}

function closeModal() {
  $('#modal-root').innerHTML = '';
}

function statusChip(item) {
  const map = {
    published: 'chip-green', pending: 'chip-blue', reserved: 'chip-orange',
    confirmed: 'chip-orange', completed: 'chip-gray', offline: 'chip-red'
  };
  return `<span class="chip ${map[item.status] || 'chip-gray'}">${esc(item.status_label)}</span>`;
}

// ---------------------------------------------------------------- 登录

function showLogin() {
  state.user = null;
  resetPasswordToggles(document.querySelector('#login-form') || document);
  if (notifyTimer) {
    clearInterval(notifyTimer);
    notifyTimer = null;
  }
  $('#app-view').hidden = true;
  $('#login-view').hidden = false;
  $('#global-refresh').hidden = true;
}

async function showApp(user) {
  state.user = user;
  $('#login-view').hidden = true;
  $('#app-view').hidden = false;
  $('#global-refresh').hidden = false;
  $('#account-name').textContent = user.nickname || user.email;
  $('#account-name').title = user.nickname || user.email;
  state.categories = await api('/api/categories');
  refreshNotifyDot();
  if (notifyTimer) {
    clearInterval(notifyTimer);
  }
  notifyTimer = setInterval(refreshNotifyDot, 15000);
  renderNavigation();
  // 所有角色登录后统一进入首页
  go('browse');
}

function renderNavigation() {
  const items = [{ id: 'browse', label: '首页' }];
  if (state.user.is_buyer) items.push({ id: 'reservations', label: '我的预约' });
  if (state.user.is_seller) {
    items.push({ id: 'publish', label: '发布商品' });
    items.push({ id: 'seller', label: '卖家中心' });
  }
  if (state.user.is_admin) {
    items.push({ id: 'audit', label: '商品审核' });
    items.push({ id: 'reports', label: '举报处理' });
    items.push({ id: 'stats', label: '日志统计' });
  }
  $('#nav').innerHTML = items.map((item) =>
    `<button class="nav-item ${state.screen === item.id ? 'active' : ''}" data-nav="${item.id}">${item.label}</button>`
  ).join('');
}

let notifyTimer = null;

async function refreshNotifyDot() {
  try {
    const list = await api('/api/notifications');
    $('#notify-dot').hidden = !list.some((item) => !item.read);
  } catch (error) {
    /* 忽略 */
  }
}

// ---------------------------------------------------------------- 路由

function go(screen, payload) {
  window.scrollTo(0, 0);
  if (screen === 'detail' && state.screen && state.screen !== 'detail') {
    state.detailReturn = state.screen;
  }
  state.screen = screen;
  const appView = document.querySelector('#app-view');
  if (appView) {
    appView.className = 'app screen-' + screen;
  }
  const fab = document.querySelector('#global-refresh');
  if (fab) {
    fab.hidden = screen === 'publish' || screen === 'detail';
  }
  if (screen === 'detail') state.detailId = payload;
  renderNavigation();
  const main = $('#main');
  main.innerHTML = '<div class="loading">加载中…</div>';
  const renderers = {
    browse: renderBrowse, detail: renderDetail, reservations: renderReservations,
    publish: renderPublish, seller: renderSeller, audit: renderAudit,
    reports: renderReports, stats: renderStats
  };
  Promise.resolve(renderers[screen] ? renderers[screen](main, payload) : null)
    .catch((error) => {
      main.innerHTML = `<div class="empty">${esc(error.message)}</div>`;
      toast(error.message, true);
    })
    .finally(() => requestAnimationFrame(syncScrollbarGutter));
}

// ---------------------------------------------------------------- 商品检索

function renderBrowse(main) {
  main.innerHTML = `
    <h1 class="page-title">全部商品</h1>
    <p class="page-sub" id="browse-sub"></p>
    <div class="browse-layout">
      <aside class="filters">
        <h3>筛选</h3>
        <div class="filter-group">
          <h4>关键字</h4>
          <input class="input" id="f-keyword" placeholder="标题或描述" value="${esc(state.filters.keyword)}" />
        </div>
        <div class="filter-group">
          <h4>分类</h4>
          <select class="select" id="f-category">
            <option value="">全部分类</option>
            ${state.categories.map((c) => `<option value="${esc(c.id)}" ${state.filters.category === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="filter-group">
          <h4>价格区间</h4>
          <div style="display:flex;gap:8px;align-items:center">
            <input class="input" id="f-min" placeholder="最低" value="${esc(state.filters.min)}" />
            <span style="color:#9aa0a6">—</span>
            <input class="input" id="f-max" placeholder="最高" value="${esc(state.filters.max)}" />
          </div>
        </div>
        <div class="filter-group">
          <h4>排序</h4>
          <select class="select" id="f-sort">
            <option value="latest" ${state.filters.sort === 'latest' ? 'selected' : ''}>最新发布</option>
            <option value="price_asc" ${state.filters.sort === 'price_asc' ? 'selected' : ''}>价格从低到高</option>
            <option value="price_desc" ${state.filters.sort === 'price_desc' ? 'selected' : ''}>价格从高到低</option>
          </select>
        </div>
        <button class="btn btn-primary" id="f-apply" style="width:100%">应用筛选</button>
        <button class="btn btn-ghost" id="f-clear" style="width:100%;margin-top:10px">清除筛选</button>
      </aside>
      <section>
        <div class="grid" id="grid"><div class="loading">加载中…</div></div>
        <div class="pager" id="pager"></div>
      </section>
    </div>`;

  const validPrice = (text) => text === '' || /^\d+(\.\d{1,2})?$/.test(text);
  $('#f-apply').addEventListener('click', () => {
    const min = $('#f-min').value.trim();
    const max = $('#f-max').value.trim();
    if (!validPrice(min) || !validPrice(max)) {
      toast('价格只能填写非负数字，最多两位小数', true);
      return;
    }
    if (min && max && Number(min) > Number(max)) {
      toast('最低价不能高于最高价', true);
      return;
    }
    state.filters.keyword = $('#f-keyword').value.trim();
    state.filters.category = $('#f-category').value;
    state.filters.min = min;
    state.filters.max = max;
    state.filters.sort = $('#f-sort').value;
    state.filters.page = 1;
    loadItems(true);
  });
  $('#f-clear').addEventListener('click', () => {
    state.filters = { keyword: '', category: '', min: '', max: '', sort: 'latest', page: 1 };
    go('browse');
  });
  $('#f-keyword').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') $('#f-apply').click();
  });
  loadItems();
}

async function loadItems(notifyEmpty = false) {
  const params = new URLSearchParams({
    keyword: state.filters.keyword, category: state.filters.category,
    min: state.filters.min, max: state.filters.max,
    sort: state.filters.sort, page: String(state.filters.page)
  });
  let data;
  try {
    data = await api('/api/items?' + params.toString());
  } catch (error) {
    const grid = $('#grid');
    if (grid) grid.innerHTML = '';
    const pager = $('#pager');
    if (pager) pager.innerHTML = '';
    const sub = $('#browse-sub');
    if (sub) sub.textContent = '';
    toast(error.message, true);
    return;
  }
  $('#browse-sub').textContent = `共 ${data.total} 件在售商品 · 按${state.filters.sort === 'latest' ? '发布时间' : '价格'}排序`;
  const grid = $('#grid');
  if (!data.items.length) {
    grid.innerHTML = '';
    $('#pager').innerHTML = '';
    if (notifyEmpty) {
      toast('没有符合条件的商品', 'info');
    }
    return;
  }
  grid.innerHTML = data.items.map((item) => `
    <article class="product-card">
      <div class="thumb">${item.image ? `<img src="${esc(item.image)}" alt="商品图片" />` : '暂无图片'}</div>
      <div class="product-title">${esc(item.title)}</div>
      <div class="price">¥${esc(item.price)}</div>
      <div class="product-foot">
        <div class="product-meta" style="margin:0">
          <span class="chip chip-gray">${esc(item.category)}</span>
          <span class="chip chip-gray">浏览 ${item.views}</span>
        </div>
        <button class="btn btn-ghost btn-sm" data-detail="${esc(item.id)}">查看详情</button>
      </div>
    </article>`).join('');
  grid.querySelectorAll('[data-detail]').forEach((button) => {
    button.addEventListener('click', () => go('detail', button.dataset.detail));
  });
  const pager = $('#pager');
  pager.innerHTML = `
    <span>第 ${data.page} / ${data.total_pages} 页</span>
    <button class="btn btn-ghost btn-sm" id="prev-page" ${data.page <= 1 ? 'disabled' : ''}>上一页</button>
    <button class="btn btn-ghost btn-sm" id="next-page" ${data.page >= data.total_pages ? 'disabled' : ''}>下一页</button>
    <span>跳至</span>
    <input class="input page-input" id="page-input" type="number" min="1" max="${data.total_pages}" value="${data.page}" />
    <button class="btn btn-primary btn-sm" id="page-go">跳转</button>`;
  const jumpToPage = () => {
    const raw = $('#page-input').value.trim();
    const value = Number(raw);
    if (!raw || !Number.isInteger(value) || value < 1 || value > data.total_pages) {
      toast(`请输入 1-${data.total_pages} 之间的页码`, true);
      $('#page-input').value = data.page;
      return;
    }
    state.filters.page = value;
    loadItems();
  };
  $('#page-go').addEventListener('click', jumpToPage);
  $('#page-input').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') jumpToPage();
  });
  $('#prev-page').addEventListener('click', () => {
    state.filters.page = Math.max(1, state.filters.page - 1);
    loadItems();
  });
  $('#next-page').addEventListener('click', () => {
    state.filters.page = Math.min(data.total_pages, state.filters.page + 1);
    loadItems();
  });
}

async function renderDetail(main) {
  const item = await api('/api/item?id=' + encodeURIComponent(state.detailId));
  state.detail = item;
  const isOwner = state.user && item.seller_id === state.user.id;
  const isAdmin = !!(state.user && state.user.is_admin);
  const canReserve = state.user && state.user.is_buyer && !isOwner && item.status === 'published';
  let mine = null;
  if (state.user && state.user.is_buyer && !isOwner) {
    try {
      const list = await api('/api/reservations');
  list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      mine = list.find((entry) => entry.item_id === item.id &&
        (entry.status === 'pending' || entry.status === 'confirmed'));
    } catch (error) {
      mine = null;
    }
  }
  main.innerHTML = `
    <div class="toolbar"><button class="btn btn-ghost btn-sm" id="back">‹ 返回</button></div>
    <div class="detail-layout">
      <div>
        <div class="detail-image">${item.image ? `<img src="${esc(item.image)}" alt="商品图片" />` : '商品图片（占位）'}</div>
        <div class="card" style="margin-top:20px">
          <h3 style="margin:0 0 12px;font-size:15px">商品描述</h3>
          <p style="color:#646a73;line-height:1.9;margin:0">${item.description ? esc(item.description) : '暂无描述'}</p>
        </div>
      </div>
      <div>
        <h1 class="detail-title">${esc(item.title)}</h1>
        <div class="price detail-price">¥${esc(item.price)}</div>
        <div class="product-meta">${statusChip(item)}<span class="chip chip-gray">${esc(item.category)}</span></div>
        <div class="meta-list">
          <div>卖家：${esc(item.seller)}　浏览：${item.views} 次</div>
          <div>发布：${esc(item.created_at)}　编号：${esc(item.id)}</div>
        </div>
        ${item.reject_reason ? `<div class="notice">驳回理由：${esc(item.reject_reason)}</div>` : ''}
        <div class="notice">
          <h3 class="side-title">预约须知</h3>
          <ul class="tips-list">
            <li>同一商品仅允许一条有效预约，先到先得。</li>
            <li>预约后等待卖家确认，确认前可以取消。</li>
            <li>平台仅记录线下交易，不涉及在线支付与物流。</li>
          </ul>
        </div>
        ${mine ? `<div class="notice" style="border-color:#f5dfb0;background:#fff9ec">
          <strong>你的预约状态：${esc(mine.status_label)}</strong><br />
          ${mine.status === 'confirmed'
            ? '卖家已确认交易，线下交付后点下面的“确认完成交易”即可结束订单。'
            : '正在等待卖家确认；确认前可在“我的预约”取消。'}
          <div style="display:flex;gap:10px;margin-top:10px">
            ${mine.status === 'confirmed' ? '<button class="btn btn-primary btn-sm" id="btn-complete">确认完成交易</button>' : ''}
            <button class="btn btn-ghost btn-sm" id="btn-myres">前往我的预约</button>
          </div>
        </div>` : ''}
        <div style="display:flex;gap:12px;margin-top:18px;flex-wrap:wrap">
          ${canReserve ? '<button class="btn btn-primary" id="btn-reserve" style="padding:14px 40px">立即预约</button>' : ''}
          ${!isOwner && !isAdmin ? '<button class="btn btn-ghost" id="btn-report" style="padding:14px 28px">举报该商品</button>' : ''}
          ${isAdmin && (item.status === 'published' || item.status === 'reserved')
            ? '<button class="btn btn-danger" id="btn-admin-offline" style="padding:14px 28px">下架并退回草稿</button>' : ''}
        </div>
        ${isOwner ? '<p class="hint">这是你发布的商品。</p>' : ''}
        ${isAdmin && item.status === 'pending' ? '<p class="hint">该商品正在等待审核，请到“商品审核”页面处理。</p>' : ''}
      </div>
    </div>`;
  $('#back').addEventListener('click', () => go(state.detailReturn || 'browse'));
  const complete = $('#btn-complete');
  if (complete) {
    complete.addEventListener('click', () => reservationAction(mine.id, 'complete'));
  }
  const myResButton = $('#btn-myres');
  if (myResButton) {
    myResButton.addEventListener('click', () => go('reservations'));
  }
  const reserve = $('#btn-reserve');
  if (reserve) {
    reserve.addEventListener('click', async () => {
      try {
        await api('/api/reserve', { method: 'POST', body: { item_id: item.id } });
        toast('预约成功，已加入“我的预约”');
        go('reservations');
      } catch (error) {
        toast(error.message, true);
      }
    });
  }
  const report = $('#btn-report');
  if (report) {
    report.addEventListener('click', async () => {
      try {
        const info = await api('/api/reports/today');
        if (info.count >= info.limit) {
          toast('每天最多举报 5 次，请明天再试', true);
          return;
        }
      } catch (error) {
        toast(error.message, true);
        return;
      }
      openReportModal(item);
    });
  }
  const adminOffline = $('#btn-admin-offline');
  if (adminOffline) {
    adminOffline.addEventListener('click', () => {
      openModal(`
        <h3>下架商品</h3>
        <p style="color:#646a73;font-size:13px;line-height:1.8">
          下架后商品退回草稿，卖家会收到通知；如已有有效预约会一并作废。
        </p>
        <div class="form-group">
          <label>下架理由（必填）</label>
          <textarea class="textarea" id="off-reason" placeholder="请说明下架原因"></textarea>
        </div>
        <div class="modal-actions">
          <button class="btn btn-ghost" id="off-cancel">取消</button>
          <button class="btn btn-danger" id="off-submit">确认下架</button>
        </div>`, (modal) => {
        modal.querySelector('#off-cancel').addEventListener('click', closeModal);
        modal.querySelector('#off-submit').addEventListener('click', async () => {
          const reason = modal.querySelector('#off-reason').value.trim();
          if (!reason) {
            toast('请填写下架理由', true);
            return;
          }
          try {
            await api('/api/admin/item', {
              method: 'POST',
              body: { id: item.id, action: 'offline', reason }
            });
            closeModal();
            toast('已下架并退回草稿');
            renderDetail(main);
          } catch (error) {
            toast(error.message, true);
          }
        });
      });
    });
  }
}

function openReportModal(item) {
  openModal(`
    <h3>举报商品</h3>
    <div class="form-group">
      <label>举报原因</label>
      <select class="select" id="r-reason">
        <option value="0">虚假描述</option>
        <option value="1">重复发布</option>
        <option value="2">违禁物品</option>
        <option value="3">联系方式</option>
        <option value="4">其他</option>
      </select>
    </div>
    <div class="form-group">
      <label>举报说明</label>
      <textarea class="textarea" id="r-desc" placeholder="请描述具体问题"></textarea>
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" id="r-cancel">取消</button>
      <button class="btn btn-primary" id="r-submit">提交举报</button>
    </div>`, (modal) => {
    modal.querySelector('#r-cancel').addEventListener('click', closeModal);
    modal.querySelector('#r-submit').addEventListener('click', async () => {
      try {
        await api('/api/report', {
          method: 'POST',
          body: { item_id: item.id, reason: modal.querySelector('#r-reason').value,
                  description: modal.querySelector('#r-desc').value }
        });
        closeModal();
        toast('举报已提交，等待管理员处理');
      } catch (error) {
        toast(error.message, true);
      }
    });
  });
}

// ---------------------------------------------------------------- 我的预约

async function renderReservations(main) {
  const list = await api('/api/reservations');
  list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const rows = list.map((item) => {
    let actions = '';
    if (item.status === 'pending') {
      actions = `<button class="btn btn-primary btn-sm" data-cancel="${esc(item.id)}">取消预约</button>
                 <span style="color:#9aa0a6;font-size:12px;margin-left:8px">等待卖家确认</span>`;
    } else if (item.status === 'confirmed') {
      actions = `<button class="btn btn-primary btn-sm" data-complete="${esc(item.id)}">确认完成交易</button>`;
    } else {
      actions = '<span style="color:#9aa0a6;font-size:12px">无需操作</span>';
    }
    const chip = item.status === 'confirmed' ? 'chip-orange'
      : item.status === 'pending' ? 'chip-blue' : 'chip-gray';
    return `<tr>
      <td><strong>${esc(item.item_title)}</strong></td>
      <td><span class="chip ${chip}">${esc(item.status_label)}</span></td>
      <td>${esc(item.created_at)}</td>
      <td>${actions}</td>
    </tr>`;
  }).join('');
  main.innerHTML = `
    <h1 class="page-title">我的预约</h1>
    <p class="page-sub">卖家确认前可取消；卖家确认后，线下交付完再点“确认完成交易”。</p>
    ${list.length ? `<table class="table fixed">
      <colgroup><col style="width:40%"><col style="width:14%"><col style="width:24%"><col style="width:22%"></colgroup>
      <thead><tr><th>商品</th><th>状态</th><th>预约时间</th><th>操作</th></tr></thead>
      <tbody>${rows}</tbody></table>` : '<div class="empty">还没有预约记录</div>'}`;
  main.querySelectorAll('[data-cancel]').forEach((button) => {
    button.addEventListener('click', () => reservationAction(button.dataset.cancel, 'cancel'));
  });
  main.querySelectorAll('[data-complete]').forEach((button) => {
    button.addEventListener('click', () => reservationAction(button.dataset.complete, 'complete'));
  });
}

async function reservationAction(id, action) {
  try {
    await api('/api/reservation/action', { method: 'POST', body: { id, action } });
    toast(action === 'cancel' ? '预约已取消' : '已确认完成');
    go('reservations');
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------------------------------------------------------------- 发布商品

function readImageFile(file, callback) {
  const reader = new FileReader();
  reader.onload = () => {
    const image = new Image();
    image.onload = () => {
      const max = 900;
      const scale = Math.min(1, max / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      callback(canvas.toDataURL('image/jpeg', 0.82));
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
}

async function renderPublish(main, payload) {
  const editingId = payload || null;
  let editing = null;
  if (editingId) {
    try {
      editing = await api('/api/item?id=' + encodeURIComponent(editingId));
    } catch (error) {
      editing = null;
    }
  }
  if (!editing) {
    state.publishImage = '';
  } else {
    state.publishImage = editing.image || '';
  }
  main.innerHTML = `
    <h1 class="page-title">${editing ? '编辑商品' : '发布商品'}</h1>
    <p class="page-sub">填写信息 → 提交审核 → 管理员通过后上架</p>
    <div class="publish-layout">
      <section class="form-card">
        <div class="form-group">
          <label>商品标题</label>
          <input class="input" id="p-title" placeholder="品类 + 型号 + 成色" value="${editing ? esc(editing.title) : ''}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>分类</label>
            <select class="select" id="p-category">
              ${state.categories.map((c) => `<option value="${esc(c.id)}" ${editing && editing.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>价格（元）</label>
            <input class="input" id="p-price" placeholder="例如 480" value="${editing ? esc(editing.price) : ''}" />
          </div>
        </div>
        <div class="form-group">
          <label>商品图片</label>
          <div class="upload-block">
            <div class="upload-actions">
              <button class="btn btn-ghost upload-btn" id="p-pick" type="button">选择图片</button>
              <button class="btn btn-ghost upload-btn" id="p-image-clear" type="button">清除图片</button>
              <span class="upload-hint">支持 JPG/PNG</span>
              <input type="file" id="p-image" accept="image/*" hidden />
            </div>
            <div id="p-preview" class="upload-preview">
              ${state.publishImage ? `<img src="${state.publishImage}" alt="预览" />` : '暂无图片'}
            </div>
          </div>
        </div>
        <div class="form-group desc-group">
          <label>商品描述</label>
          <textarea class="textarea" id="p-desc" placeholder="成色、使用情况、交易地点等">${editing ? esc(editing.description) : ''}</textarea>
        </div>
        <div class="publish-actions" style="display:flex;gap:12px">
          <button class="btn btn-ghost" id="p-draft" style="padding:13px 28px">保存草稿</button>
          <button class="btn btn-primary" id="p-submit" style="padding:13px 40px">提交审核</button>
        </div>
      </section>
      <aside class="publish-side">
        <div class="card">
          <h3 class="side-title">发布规范</h3>
          <ul class="tips-list">
            <li>标题写清品类、型号与成色，避免出现联系方式。</li>
            <li>同一商品请勿重复发布，重复发布将被驳回。</li>
            <li>价格修改后需要重新提交审核。</li>
            <li>图片建议使用实物照片，最多一张。</li>
          </ul>
        </div>
        <div class="tip-card">
          <strong>审核说明</strong>
          <p class="tip-text">提交后进入管理员待审核列表，一般 1 个工作日内完成审核。驳回时会给出理由，可在草稿中修改后重新提交。</p>
        </div>
      </aside>
    </div>`;

  const preview = $('#p-preview');
  const fileInput = $('#p-image');
  $('#p-pick').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      return;
    }
    readImageFile(file, (dataUrl) => {
      state.publishImage = dataUrl;
      preview.innerHTML = `<img src="${dataUrl}" alt="预览" />`;
    });
  });
  $('#p-image-clear').addEventListener('click', () => {
    state.publishImage = '';
    fileInput.value = '';
    preview.textContent = '未选择图片';
  });

  const submit = async (withSubmit) => {
    const body = {
      title: $('#p-title').value.trim(),
      category: $('#p-category').value,
      price: $('#p-price').value.trim(),
      description: $('#p-desc').value.trim(),
      image: state.publishImage
    };
    try {
      if (editingId) {
        await api('/api/seller/draft', {
          method: 'POST',
          body: { ...body, id: editingId }
        });
        if (withSubmit) {
          await api('/api/seller/action', {
            method: 'POST',
            body: { id: editingId, action: 'submit' }
          });
        }
      } else {
        await api('/api/seller/item', {
          method: 'POST',
          body: { ...body, submit: withSubmit ? '1' : '0' }
        });
      }
      state.publishImage = '';
      toast(withSubmit ? '已提交审核' : '草稿已保存');
      go('seller');
    } catch (error) {
      toast(error.message, true);
    }
  };
  $('#p-draft').addEventListener('click', () => submit(false));
  $('#p-submit').addEventListener('click', () => submit(true));
}

// ---------------------------------------------------------------- 卖家中心

async function renderSeller(main) {
  const data = await api('/api/seller/summary');
  data.items.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  data.reservations.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const stats = data.stats;
  main.innerHTML = `
    <h1 class="page-title">我的商品</h1>
    <p class="page-sub">管理在售、待审核与已完成的商品</p>
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">在售中</div><div class="kpi-value">${stats.published}</div><div class="kpi-hint">已发布</div></div>
      <div class="kpi"><div class="kpi-label">待审核</div><div class="kpi-value">${stats.pending}</div><div class="kpi-hint">等待管理员</div></div>
      <div class="kpi"><div class="kpi-label">预约中</div><div class="kpi-value">${stats.reserved}</div><div class="kpi-hint">含待确认</div></div>
      <div class="kpi"><div class="kpi-label">已完成</div><div class="kpi-value">${stats.completed}</div><div class="kpi-hint">历史成交</div></div>
    </div>
    <div class="tabs-row">
      <button class="tab-button ${state.sellerTab === 'items' ? 'active' : ''}" data-tab="items">商品列表</button>
      <button class="tab-button ${state.sellerTab === 'reservations' ? 'active' : ''}" data-tab="reservations">待确认预约 (${data.reservations.length})</button>
    </div>
    <div id="seller-body"></div>`;
  main.querySelectorAll('[data-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      state.sellerTab = button.dataset.tab;
      renderSeller(main);
    });
  });
  const body = $('#seller-body');
  if (state.sellerTab === 'reservations') {
    if (!data.reservations.length) {
      body.innerHTML = '<div class="empty">暂无待确认预约</div>';
    } else {
      body.innerHTML = `<table class="table fixed">
        <colgroup><col style="width:40%"><col style="width:20%"><col style="width:24%"><col style="width:16%"></colgroup>
        <thead><tr><th>商品</th><th>买家</th><th>预约时间</th><th>操作</th></tr></thead><tbody>
        ${data.reservations.map((item) => `<tr>
          <td><strong>${esc(item.item_title)}</strong></td>
          <td>${esc(item.buyer)}</td>
          <td>${esc(item.created_at)}</td>
          <td><button class="btn btn-primary btn-sm" data-confirm="${esc(item.id)}">确认交易</button></td>
        </tr>`).join('')}
      </tbody></table>`;
      body.querySelectorAll('[data-confirm]').forEach((button) => {
        button.addEventListener('click', async () => {
          try {
            await api('/api/reservation/action', { method: 'POST', body: { id: button.dataset.confirm, action: 'confirm' } });
            toast('已确认交易');
            renderSeller(main);
          } catch (error) {
            toast(error.message, true);
          }
        });
      });
    }
    return;
  }
  if (!data.items.length) {
    body.innerHTML = '<div class="empty">还没有发布商品</div>';
    return;
  }
  body.innerHTML = `<table class="table fixed">
    <colgroup><col style="width:38%"><col style="width:12%"><col style="width:13%"><col style="width:9%"><col style="width:28%"></colgroup>
    <thead><tr><th>商品</th><th>价格</th><th>状态</th><th>浏览</th><th>操作</th></tr></thead><tbody>
    ${data.items.map((item) => `<tr>
      <td>
        <div class="cell-item">
          <span class="cell-thumb">${item.image ? `<img src="${esc(item.image)}" alt="" />` : '无图'}</span>
          <span><strong>${esc(item.title)}</strong><br /><span style="color:#9aa0a6;font-size:12px">${esc(item.id)}</span></span>
        </div>
      </td>
      <td class="price">¥${esc(item.price)}</td>
      <td>${statusChip(item)}</td>
      <td>${item.views}</td>
      <td>
        ${item.status === 'draft' ? `<button class="btn btn-primary btn-sm" data-edit="${esc(item.id)}">编辑</button>` : ''}
        ${item.status === 'draft' ? `<button class="btn btn-ghost btn-sm" data-submit="${esc(item.id)}">提交审核</button>` : ''}
        ${item.status === 'draft' ? `<button class="btn btn-danger btn-sm" data-delete="${esc(item.id)}">删除</button>` : ''}
        ${item.status === 'published' || item.status === 'reserved' ? `<button class="btn btn-ghost btn-sm" data-offline="${esc(item.id)}">下架</button>` : ''}
        ${item.status === 'draft' ? '' : `<button class="btn btn-ghost btn-sm" data-view="${esc(item.id)}">查看</button>`}
      </td>
    </tr>`).join('')}
  </tbody></table>`;
  body.querySelectorAll('[data-submit]').forEach((button) => {
    button.addEventListener('click', () => sellerAction(button.dataset.submit, 'submit', main));
  });
  body.querySelectorAll('[data-offline]').forEach((button) => {
    button.addEventListener('click', () => sellerAction(button.dataset.offline, 'offline', main));
  });
  body.querySelectorAll('[data-edit]').forEach((button) => {
    button.addEventListener('click', () => go('publish', button.dataset.edit));
  });
  body.querySelectorAll('[data-delete]').forEach((button) => {
    button.addEventListener('click', () => {
      openModal(`
        <h3>删除草稿</h3>
        <p style="color:#646a73;line-height:1.8">删除后不可恢复，确定删除这条草稿吗？</p>
        <div class="modal-actions">
          <button class="btn btn-ghost" id="delete-cancel">取消</button>
          <button class="btn btn-danger" id="delete-confirm">删除</button>
        </div>`, (modal) => {
        modal.querySelector('#delete-cancel').addEventListener('click', closeModal);
        modal.querySelector('#delete-confirm').addEventListener('click', async () => {
          try {
            await api('/api/seller/delete', {
              method: 'POST',
              body: { id: button.dataset.delete }
            });
            closeModal();
            toast('草稿已删除');
            renderSeller(main);
          } catch (error) {
            toast(error.message, true);
          }
        });
      });
    });
  });
  body.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => go('detail', button.dataset.view));
  });
}

async function sellerAction(id, action, main) {
  try {
    await api('/api/seller/action', { method: 'POST', body: { id, action } });
    toast(action === 'submit' ? '已提交审核' : '商品已下架');
    renderSeller(main);
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------------------------------------------------------------- 商品审核

async function renderAudit(main) {
  state.audit = await api('/api/audit');
  state.audit.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  state.auditIndex = state.audit.length ? 0 : -1;
  if (!state.audit.length) {
    main.innerHTML = `
      <h1 class="page-title">商品审核</h1>
      <p class="page-sub">待审核 0 件 · 驳回必须填写理由</p>
      <div class="empty">没有待审核商品</div>`;
    return;
  }
  main.innerHTML = `
    <h1 class="page-title">商品审核</h1>
    <p class="page-sub">待审核 ${state.audit.length} 件 · 驳回必须填写理由</p>
    <div class="split">
      <div id="audit-list"></div>
      <div id="audit-detail"></div>
    </div>`;
  renderAuditList(main);
}

function renderAuditList(main) {
  const list = $('#audit-list');
  if (!state.audit.length) {
    list.innerHTML = '<div class="empty">没有待审核商品</div>';
    $('#audit-detail').innerHTML = '';
    return;
  }
  list.innerHTML = `<table class="table fixed">
    <colgroup><col style="width:38%"><col style="width:20%"><col style="width:14%"><col style="width:28%"></colgroup>
    <thead><tr><th>商品</th><th>卖家</th><th>价格</th><th>提交时间</th></tr></thead><tbody>
    ${state.audit.map((item, index) => `<tr class="${index === state.auditIndex ? 'selected' : ''}" data-audit="${index}">
      <td><strong>${esc(item.title)}</strong></td>
      <td>${esc(item.seller)}</td>
      <td class="price">¥${esc(item.price)}</td>
      <td>${esc(item.created_at)}</td>
    </tr>`).join('')}
  </tbody></table>`;
  list.querySelectorAll('[data-audit]').forEach((row) => {
    row.addEventListener('click', () => {
      state.auditIndex = Number(row.dataset.audit);
      renderAuditList(main);
    });
  });
  renderAuditDetail(main);
}

function renderAuditDetail(main) {
  const item = state.audit[state.auditIndex];
  const panel = $('#audit-detail');
  if (!item) {
    panel.innerHTML = '';
    return;
  }
  panel.innerHTML = `<div class="card">
    ${item.image ? `<div class="audit-image"><img src="${esc(item.image)}" alt="商品图片" /></div>` : ''}
    <h2 style="margin:0 0 10px;font-size:19px">${esc(item.title)}</h2>
    <div class="price" style="font-size:22px">¥${esc(item.price)}</div>
    <div class="meta-list">
      <div>卖家：${esc(item.seller)}</div>
      <div>分类：${esc(item.category)}</div>
      <div>编号：${esc(item.id)}</div>
    </div>
    <p style="color:#646a73;line-height:1.9">${esc(item.description)}</p>
    <div class="form-group">
      <label>驳回理由（驳回时必填）</label>
      <textarea class="textarea" id="a-reason" placeholder="请说明具体原因，将同步给卖家"></textarea>
    </div>
    <div style="display:flex;gap:10px">
      <button class="btn btn-primary" id="a-approve">通过并发布</button>
      <button class="btn btn-danger" id="a-reject">驳回并退回草稿</button>
    </div>
  </div>`;
  $('#a-approve').addEventListener('click', () => auditAction(item.id, 'approve', '', main));
  $('#a-reject').addEventListener('click', () => auditAction(item.id, 'reject', $('#a-reason').value, main));
}

async function auditAction(id, action, reason, main) {
  try {
    await api('/api/audit', { method: 'POST', body: { id, action, reason } });
    toast(action === 'approve' ? '已通过并发布' : '已驳回并退回草稿');
    renderAudit(main);
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------------------------------------------------------------- 举报处理

async function renderReports(main) {
  state.reports = await api('/api/reports');
  state.reports.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  state.reportIndex = state.reports.length ? 0 : -1;
  if (!state.reports.length) {
    main.innerHTML = `
      <h1 class="page-title">举报处理</h1>
      <p class="page-sub">待处理 0 条 · 判定成立将下架商品并作废预约</p>
      <div class="empty">没有待处理举报</div>`;
    return;
  }
  main.innerHTML = `
    <h1 class="page-title">举报处理</h1>
    <p class="page-sub">待处理 ${state.reports.length} 条 · 判定成立将下架商品并作废预约</p>
    <div class="split">
      <div id="report-list"></div>
      <div id="report-detail"></div>
    </div>`;
  renderReportList(main);
}

function renderReportList(main) {
  const list = $('#report-list');
  if (!state.reports.length) {
    list.innerHTML = '<div class="empty">没有待处理举报</div>';
    $('#report-detail').innerHTML = '';
    return;
  }
  list.innerHTML = `<div class="list">
    ${state.reports.map((item, index) => `<div class="list-item ${index === state.reportIndex ? 'active' : ''}" data-report="${index}">
      <div class="title">${esc(item.item_title)}</div>
      <div class="meta"><span class="chip chip-red">${esc(item.reason_label)}</span> ${esc(item.reporter)} · ${esc(item.created_at)}</div>
    </div>`).join('')}
  </div>`;
  list.querySelectorAll('[data-report]').forEach((row) => {
    row.addEventListener('click', () => {
      state.reportIndex = Number(row.dataset.report);
      renderReportList(main);
    });
  });
  renderReportDetail(main);
}

function renderReportDetail(main) {
  const report = state.reports[state.reportIndex];
  const panel = $('#report-detail');
  if (!report) {
    panel.innerHTML = '';
    return;
  }
  panel.innerHTML = `<div class="card">
    <h2 style="margin:0 0 8px;font-size:19px">${esc(report.item_title)}</h2>
    <span class="chip chip-red">${esc(report.reason_label)}</span>
    <div class="meta-list">
      <div>举报人：${esc(report.reporter)}</div>
      <div>提交时间：${esc(report.created_at)}</div>
      <div>该商品历史举报 ${report.history} 条</div>
    </div>
    <p style="color:#646a73;line-height:1.9">说明：${esc(report.description)}</p>
    <div class="tip-card" style="margin-bottom:16px">
      判定成立将立即下架商品，并作废该商品的有效预约、通知买家。此操作会写入操作日志。
    </div>
    <div class="form-group">
      <label>处理备注</label>
      <textarea class="textarea" id="rp-note" placeholder="可填写处理说明"></textarea>
    </div>
    <div style="display:flex;gap:10px">
      <button class="btn btn-danger" id="rp-uphold">判定成立并下架</button>
      <button class="btn btn-ghost" id="rp-reject">判定不成立</button>
    </div>
  </div>`;
  $('#rp-uphold').addEventListener('click', () => reportAction(report.id, '1', $('#rp-note').value, main));
  $('#rp-reject').addEventListener('click', () => reportAction(report.id, '0', $('#rp-note').value, main));
}

async function reportAction(id, uphold, note, main) {
  try {
    await api('/api/reports', { method: 'POST', body: { id, uphold, note } });
    toast(uphold === '1' ? '举报成立，商品已下架' : '举报已驳回');
    renderReports(main);
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------------------------------------------------------------- 统计

async function renderStats(main) {
  const stats = await api('/api/stats');
  const logQuery = '?limit=15&offset=0' +
    (state.logTarget ? '&target=' + encodeURIComponent(state.logTarget) : '');
  const logs = await api('/api/logs' + logQuery);
  state.logOffset = logs.length;
  const maxCategory = Math.max(1, ...stats.categories.map((item) => item.count));
  const maxDaily = Math.max(1, ...stats.daily);
  const points = stats.daily.map((value, index) => {
    const x = 20 + index * 66;
    const y = 150 - (value / maxDaily) * 120;
    return { x, y, value };
  });
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
  main.innerHTML = `
    <h1 class="page-title">统计报表</h1>
    <p class="page-sub">统计口径：已取消预约不计入成功，已下架不计入已发布</p>
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">新增商品</div><div class="kpi-value">${stats.new_items}</div><div class="kpi-hint">近 7 天</div></div>
      <div class="kpi"><div class="kpi-label">预约成功</div><div class="kpi-value">${stats.successful_reservations}</div><div class="kpi-hint">近 7 天</div></div>
      <div class="kpi"><div class="kpi-label">待处理举报</div><div class="kpi-value">${stats.pending_reports}</div><div class="kpi-hint">需要处理</div></div>
      <div class="kpi"><div class="kpi-label">活跃用户</div><div class="kpi-value">${stats.active_users}</div><div class="kpi-hint">全部</div></div>
    </div>
    <div class="charts">
      <div class="chart-card">
        <div class="chart-title">各分类商品数量</div>
        <div class="bars">
          ${stats.categories.map((item, index) => `<div class="bar-item">
            <div class="bar-value">${item.count}</div>
            <div class="bar ${index % 2 ? 'alt' : ''}" style="height:${Math.max(6, (item.count / maxCategory) * 150)}px"></div>
            <div class="bar-label">${esc(item.name)}</div>
          </div>`).join('')}
        </div>
      </div>
      <div class="chart-card">
        <div class="chart-title">近 7 天预约量</div>
        <svg viewBox="0 0 460 180" style="width:100%;height:190px">
          <line x1="10" y1="150" x2="450" y2="150" stroke="#e5e8ef" />
          <path d="${path}" fill="none" stroke="#2f6bff" stroke-width="2.5" />
          ${points.map((point) => `<circle cx="${point.x}" cy="${point.y}" r="4" fill="#2f6bff" />`).join('')}
        </svg>
      </div>
    </div>
    <div class="toolbar">
      <h2 style="margin:0;font-size:18px">最近操作日志</h2>
      <div class="spacer"></div>
      <select class="select" id="log-target" style="width:140px">
        <option value="">全部对象</option>
        <option value="商品" ${state.logTarget === '商品' ? 'selected' : ''}>商品</option>
        <option value="预约" ${state.logTarget === '预约' ? 'selected' : ''}>预约</option>
        <option value="举报" ${state.logTarget === '举报' ? 'selected' : ''}>举报</option>
      </select>
    </div>
    <table class="table fixed">
      <colgroup><col style="width:20%"><col style="width:24%"><col style="width:18%"><col style="width:38%"></colgroup>
      <thead><tr><th>时间</th><th>操作人</th><th>操作</th><th>对象</th></tr></thead>
      <tbody id="log-body">
        ${logs.map((log) => `<tr>
          <td>${esc(log.time)}</td>
          <td>${esc(log.operator)}</td>
          <td><strong>${esc(log.action)}</strong></td>
          <td>${esc(log.target_type)} / ${esc(log.target_id)}</td>
        </tr>`).join('') || '<tr><td colspan="4" class="empty">暂无日志</td></tr>'}
      </tbody>
    </table>
    <div style="text-align:center;margin-top:16px">
      <button class="btn btn-ghost" id="log-more" ${logs.length < 15 ? 'hidden' : ''}>显示更多</button>
    </div>`;
  $('#log-target').addEventListener('change', (event) => {
    state.logTarget = event.target.value;
    renderStats(main);
  });
  const more = $('#log-more');
  if (more) {
    more.addEventListener('click', async () => {
      const query = '?limit=15&offset=' + state.logOffset +
        (state.logTarget ? '&target=' + encodeURIComponent(state.logTarget) : '');
      try {
        const next = await api('/api/logs' + query);
        state.logOffset += next.length;
        const body = $('#log-body');
        if (body.querySelector('.empty')) {
          body.innerHTML = '';
        }
        body.insertAdjacentHTML('beforeend', next.map((log) => `<tr>
          <td>${esc(log.time)}</td>
          <td>${esc(log.operator)}</td>
          <td><strong>${esc(log.action)}</strong></td>
          <td>${esc(log.target_type)} / ${esc(log.target_id)}</td>
        </tr>`).join(''));
        if (next.length < 15) {
          more.hidden = true;
        }
      } catch (error) {
        toast(error.message, true);
      }
    });
  }
}

// ---------------------------------------------------------------- 通知

async function openNotifications() {
  try {
    const list = await api('/api/notifications');
    list.sort((a, b) => String(b.time).localeCompare(String(a.time)));
    openModal(`
      <h3>通知</h3>
      <div style="max-height:340px;overflow:auto">
        ${list.length ? list.map((item) => `<div style="padding:10px 0;border-bottom:1px solid #e5e8ef">
          <div style="color:${item.read ? '#9aa0a6' : '#2f6bff'};font-size:13px"><strong>${esc(item.type)}</strong></div>
          <div style="color:#646a73;font-size:13px;margin:4px 0">${esc(item.content)}</div>
          <div style="color:#9aa0a6;font-size:12px">${esc(item.time)}</div>
        </div>`).join('') : '<div class="empty">暂无通知</div>'}
      </div>
      <div class="modal-actions">
        ${state.user.is_admin ? '' : '<button class="btn btn-ghost" id="n-mine">我的预约</button>'}
        <button class="btn btn-ghost" id="n-close">关闭</button>
        <button class="btn btn-primary" id="n-read">全部标记为已读</button>
      </div>`, (modal) => {
      modal.querySelector('#n-close').addEventListener('click', closeModal);
      const mine = modal.querySelector('#n-mine');
      if (mine) {
        mine.addEventListener('click', () => {
          closeModal();
          go('reservations');
        });
      }
      modal.querySelector('#n-read').addEventListener('click', async () => {
        try {
          await api('/api/notifications/read', { method: 'POST' });
          closeModal();
          refreshNotifyDot();
          toast('已全部标记为已读');
        } catch (error) {
          toast(error.message, true);
        }
      });
    });
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------------------------------------------------------------- 事件绑定

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((item) => item.classList.remove('active'));
    tab.classList.add('active');
    const showRegister = tab.dataset.tab === 'register';
    $('#login-form').hidden = showRegister;
    $('#register-form').hidden = !showRegister;
    resetRegisterForm();
  });
});

$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    const payload = await api('/api/login', {
      method: 'POST',
      body: { account: form.get('account'), password: form.get('password') }
    });
    if (!payload.sid) {
      toast('服务端版本过旧，请重启服务并刷新页面', true);
      return;
    }
    const user = payload.user || payload;
    if (!user || !user.email) {
      clearSession();
      toast('登录响应异常，请刷新页面重试', true);
      return;
    }
    state.sid = payload.sid;
    sessionStorage.setItem('campus_sid', payload.sid);
    await showApp(user);
    toast('登录成功，欢迎 ' + user.email);
  } catch (error) {
    toast(error.message, true);
  }
});

$('#register-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    await api('/api/register', {
      method: 'POST',
      body: {
        email: form.get('email'), phone: form.get('phone'),
        nickname: form.get('nickname'),
        password: form.get('password'), seller: form.get('seller') ? '1' : '0'
      }
    });
    toast('注册成功，请登录');
    resetRegisterForm();
    document.querySelector('.tab[data-tab="login"]').click();
  } catch (error) {
    toast(error.message, true);
  }
});

document.addEventListener('click', (event) => {
  const nav = event.target.closest('[data-nav]');
  if (nav) {
    go(nav.dataset.nav);
  }
});

$('#global-refresh').addEventListener('click', () => {
  if (!state.user) {
    return;
  }
  refreshNotifyDot();
  if (state.screen === 'detail') {
    go('detail', state.detailId);
  } else {
    go(state.screen);
  }
});

function updateBackToTop() {
  const button = document.querySelector('#back-to-top');
  if (button) {
    button.hidden = window.scrollY < 240;
  }
}

window.addEventListener('scroll', updateBackToTop, { passive: true });

$('#back-to-top').addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

function closeAccountMenu() {
  const dropdown = document.querySelector('#account-dropdown');
  if (dropdown) {
    dropdown.hidden = true;
  }
}

function resetPasswordToggles(scope = document) {
  scope.querySelectorAll('.password-toggle').forEach((button) => {
    const input = document.getElementById(button.dataset.target);
    if (input) {
      input.type = 'password';
    }
    button.textContent = '显示';
  });
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('.password-toggle');
  if (!button) {
    return;
  }
  const input = document.getElementById(button.dataset.target);
  if (!input) {
    return;
  }
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  button.textContent = show ? '隐藏' : '显示';
});

$('#btn-account').addEventListener('click', (event) => {
  event.stopPropagation();
  const dropdown = document.querySelector('#account-dropdown');
  dropdown.hidden = !dropdown.hidden;
});

document.addEventListener('click', (event) => {
  if (!event.target.closest('.account-menu')) {
    closeAccountMenu();
  }
});

$('#menu-logout').addEventListener('click', async () => {
  closeAccountMenu();
  try {
    await api('/api/logout', { method: 'POST' });
  } catch (error) {
    /* 忽略 */
  }
  clearSession();
  showLogin();
});

$('#menu-nickname').addEventListener('click', () => {
  closeAccountMenu();
  openModal(`
    <h3>修改用户名</h3>
    <div class="form-group">
      <label>新昵称</label>
      <input class="input" id="nickname-input" value="${esc(state.user.nickname || '')}" placeholder="2-16 个字符" />
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" id="nickname-cancel">取消</button>
      <button class="btn btn-primary" id="nickname-save">保存</button>
    </div>`, (modal) => {
    modal.querySelector('#nickname-cancel').addEventListener('click', closeModal);
    modal.querySelector('#nickname-save').addEventListener('click', async () => {
      try {
        const updated = await api('/api/profile/nickname', {
          method: 'POST',
          body: { nickname: modal.querySelector('#nickname-input').value.trim() }
        });
        state.user.nickname = updated.nickname;
        document.querySelector('#account-name').textContent =
          updated.nickname || updated.email;
        document.querySelector('#account-name').title =
          updated.nickname || updated.email;
        closeModal();
        toast('用户名已修改');
      } catch (error) {
        toast(error.message, true);
      }
    });
  });
});

$('#menu-password').addEventListener('click', () => {
  closeAccountMenu();
  openModal(`
    <h3>修改密码</h3>
    <div class="form-group">
      <label>原密码</label>
      <input class="input" type="password" id="old-password" />
    </div>
    <div class="form-group">
      <label>新密码</label>
      <input class="input" type="password" id="new-password" placeholder="至少 8 位，含字母与数字" />
    </div>
    <div class="form-group">
      <label>确认新密码</label>
      <input class="input" type="password" id="confirm-password" />
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" id="password-cancel">取消</button>
      <button class="btn btn-primary" id="password-save">保存</button>
    </div>`, (modal) => {
    modal.querySelector('#password-cancel').addEventListener('click', closeModal);
    modal.querySelector('#password-save').addEventListener('click', async () => {
      const oldPassword = modal.querySelector('#old-password').value;
      const newPassword = modal.querySelector('#new-password').value;
      const confirmPassword = modal.querySelector('#confirm-password').value;
      if (newPassword !== confirmPassword) {
        toast('两次输入的新密码不一致', true);
        return;
      }
      try {
        await api('/api/profile/password', {
          method: 'POST',
          body: { old_password: oldPassword, new_password: newPassword }
        });
        closeModal();
        toast('密码已修改');
      } catch (error) {
        toast(error.message, true);
      }
    });
  });
});

$('#btn-notify').addEventListener('click', openNotifications);

// 启动：检查是否已登录，并对比前后端版本，提示刷新旧页面
(async function boot() {
  try {
    const version = await api('/api/version');
    if (version && version.version !== APP_VERSION) {
      toast('检测到新版本，请按 Ctrl+F5 刷新页面', true);
    }
  } catch (error) {
    /* 旧服务端可能没有该接口，忽略 */
  }
  try {
    const user = await api('/api/me');
    if (user) {
      await showApp(user);
    } else {
      showLogin();
    }
  } catch (error) {
    showLogin();
  }
})();

setTimeout(syncScrollbarGutter, 0);

// 浏览器前进/后退或从往返缓存恢复时，注册表单同样保持为空。
window.addEventListener('pageshow', () => {
  resetRegisterForm();
});
