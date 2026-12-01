(function () {
  'use strict';

  // A and B share this catalogue when their static previews run on the same origin.
  var STORAGE_KEY = 'platform.installation-packages.v1';
  var VERSION = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
  var categories = {
    'android-native': {type: 'native', platform: 'Android'},
    'android-fast': {type: 'fast', platform: 'Android'},
    'ios-native': {type: 'native', platform: 'iOS'},
    pwa: {type: 'pwa', platform: 'PWA'}
  };
  var typeLabels = {native: '原生包', fast: '极速包', pwa: '快捷入口'};
  var pageSize = 10;

  function escape(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char];
    });
  }
  function date() {
    return new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());
  }
  function compareVersions(left, right) {
    var a = left.split('.').map(Number), b = right.split('.').map(Number);
    return (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);
  }
  function requiresChannelPackaging(pkg) { return pkg.platform === 'Android' && (pkg.type === 'native' || pkg.type === 'fast'); }
  function published(pkg, version) {
    return pkg.versions.find(function (item) { return item.version === version && item.status === 'published'; });
  }
  function minimumChoices(pkg) {
    if (!requiresChannelPackaging(pkg) || pkg.status !== 'published' || !published(pkg, pkg.currentVersion)) return [];
    return pkg.versions.filter(function (item) {
      return item.status === 'published' && compareVersions(item.version, pkg.currentVersion) <= 0;
    }).sort(function (a, b) { return compareVersions(b.version, a.version); });
  }
  function fileNameFromUrl(url) {
    var file = url.pathname.split('/').pop();
    try { return decodeURIComponent(file).slice(0, 120); } catch (error) { return file.slice(0, 120); }
  }
  function seedVersion(version, url, at, notes, draft) {
    return {version: version, url: url, fileName: fileNameFromUrl(new URL(url)), size: '', status: draft ? 'draft' : 'published', createdAt: at, publishedAt: draft ? '' : at, notes: notes};
  }
  function seedPackage(id, name, category, minimum, versions) {
    var latest = versions[0];
    return Object.assign({
      id: id, name: name, status: latest.status, currentVersion: latest.publishedAt ? latest.version : '',
      minCompatibleVersion: minimum, updatedAt: latest.createdAt, versions: versions
    }, categories[category]);
  }
  function seed() {
    return [
      seedPackage('PK1001', 'Android 原生通用包', 'android-native', '2.4.0', [
        seedVersion('2.4.0', 'https://download.play-demo.com/android/2.4.0.apk', '2026-11-01', '更新启动流程和安装兼容性。'),
        seedVersion('2.3.0', 'https://download.play-demo.com/android/2.3.0.apk', '2026-10-20', '原生包基础版本。')
      ]),
      seedPackage('PK1002', 'PWA 快捷入口', 'pwa', '', [
        seedVersion('1.8.0', 'https://pwa.play-demo.com/', '2026-11-01', '更新快捷入口展示。'),
        seedVersion('1.7.0', 'https://pwa.play-demo.com/v1.7/', '2026-10-18', '快捷入口基础版本。')
      ]),
      seedPackage('PK1003', 'Android 视频推广母包', 'android-native', '2.4.0', [
        seedVersion('2.4.1', 'https://download.play-demo.com/tiktok/2.4.1.apk', '2026-11-08', '更新视频推广渠道参数。'),
        seedVersion('2.4.0', 'https://download.play-demo.com/tiktok/2.4.0.apk', '2026-11-01', '视频推广历史版本。')
      ]),
      seedPackage('PK1004', 'Android 极速包', 'android-fast', '1.3.0', [
        seedVersion('1.3.0', 'https://download.play-demo.com/fast/1.3.0.apk', '2026-11-05', '提供轻量安装包。')
      ]),
      seedPackage('PK1005', 'iOS 原生包', 'ios-native', '', [
        seedVersion('1.0.0', 'https://download.play-demo.com/ios/1.0.0.ipa', '2026-11-11', '首个版本，待发布。', true)
      ])
    ];
  }
  function readCatalog() {
    var raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return {raw: null, packages: seed()};
    var parsed = JSON.parse(raw);
    if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.packages) || !parsed.packages.every(function (pkg) {
      return pkg && typeof pkg.id === 'string' && typeof pkg.name === 'string' &&
        Array.isArray(pkg.versions) && pkg.versions.every(function (item) { return item && VERSION.test(item.version); });
    })) throw new Error('Invalid installation package catalogue');
    var migrated = false;
    parsed.packages.forEach(function (pkg) {
      if (pkg.status !== 'disabled') return;
      var release = pkg.versions.find(function (item) { return item.version === pkg.currentVersion && item.status === 'published'; });
      pkg.status = release ? 'published' : 'draft';
      migrated = true;
    });
    if (migrated) {
      // Keep packages from earlier prototypes usable after the status control is removed.
      raw = JSON.stringify({schemaVersion: 1, packages: parsed.packages});
      try { window.localStorage.setItem(STORAGE_KEY, raw); } catch (error) {}
    }
    return {raw: raw, packages: parsed.packages};
  }
  function inputValues(form) {
    return Object.fromEntries(Array.from(new FormData(form), function (item) { return [item[0], String(item[1]).trim()]; }));
  }
  function applyPackage(items, id, values) {
    if (!values.name || values.name.length > 50) throw new Error('请输入 1 至 50 个字符的包名称。');
    if (id) {
      var existing = items.find(function (item) { return item.id === id; });
      if (!existing) throw new Error('此包已不存在，请关闭窗口后重试。');
      if (existing.name !== values.name) { existing.name = values.name; existing.updatedAt = date(); }
      return existing;
    }
    if (!Object.hasOwn(categories, values.category)) throw new Error('请选择有效的类型和平台。');
    var sequence = items.reduce(function (last, item) {
      return /^PK\d+$/.test(item.id) ? Math.max(last, Number(item.id.slice(2))) : last;
    }, 1000);
    var pkg = Object.assign({id: 'PK' + (sequence + 1), name: values.name, status: 'draft', currentVersion: '', minCompatibleVersion: '', updatedAt: date(), versions: []}, categories[values.category]);
    items.unshift(pkg);
    return pkg;
  }
  function applyVersion(pkg, previous, values) {
    if (!VERSION.test(values.version)) throw new Error('版本号请输入三段数字，例如 2.5.0；每段请勿补零。');
    var original = pkg.versions.find(function (item) { return item.version === previous; });
    if (previous && (!original || original.status !== 'draft')) throw new Error('只能编辑尚未发布的版本草稿。');
    if (pkg.versions.some(function (item) { return item !== original && item.version === values.version; })) throw new Error('该版本号已经存在。');
    var address;
    try { address = new URL(values.downloadUrl); } catch (error) { /* The field error below covers malformed URLs. */ }
    if (!address || address.protocol !== 'https:' || address.username || address.password || values.downloadUrl.length > 500) {
      throw new Error('请输入有效的 HTTPS 地址。');
    }
    var name = values.fileName || fileNameFromUrl(address);
    if (name.length > 120 || /[\\/\x00-\x1f\x7f]/.test(name)) throw new Error('文件名称不能包含斜杠或控制字符。');
    if (values.notes.length > 500) throw new Error('更新说明最多 500 个字符。');
    var version = Object.assign({}, original, {
      version: values.version, url: address.href, fileName: name, size: '',
      status: 'draft', createdAt: original ? original.createdAt : date(), publishedAt: '', notes: values.notes
    });
    if (original) pkg.versions[pkg.versions.indexOf(original)] = version;
    else pkg.versions.unshift(version);
    pkg.updatedAt = date();
    return version;
  }
  function validatePublication(pkg, draft) {
    var current = published(pkg, pkg.currentVersion);
    if (current && compareVersions(draft.version, current.version) <= 0) {
      throw new Error('新版本号必须高于当前发布版本。');
    }
  }
  function publishVersion(pkg, versionNumber) {
    var draft = pkg.versions.find(function (item) { return item.version === versionNumber && item.status === 'draft'; });
    if (!draft) throw new Error('此版本已不在草稿中，请重新打开版本列表。');
    validatePublication(pkg, draft);
    draft.status = 'published';
    draft.publishedAt = date();
    pkg.status = 'published';
    pkg.currentVersion = draft.version;
    pkg.updatedAt = draft.publishedAt;
  }
  function applyMinimum(pkg, value) {
    var choices = minimumChoices(pkg);
    if (!choices.length || (value && !choices.some(function (item) { return item.version === value; }))) {
      throw new Error('请选择不高于当前版本的已发布版本。');
    }
    if ((pkg.minCompatibleVersion || '') !== value) { pkg.minCompatibleVersion = value; pkg.updatedAt = date(); }
  }

  function init() {
    var get = function (id) { return document.getElementById(id); };
    var app = get('ap-app'), dialog = get('ap-dialog'), rows = get('ap-package-rows'), versionRows = get('ap-version-rows'), filters = get('ap-filters');
    if (!app || !dialog || !rows || !versionRows || !filters || typeof dialog.showModal !== 'function') return;
    var packageForm = get('ap-package-form'), versionForm = get('ap-version-form'), minimumForm = get('ap-minimum-form'), publishForm = get('ap-publish-form');
    if (!packageForm || !versionForm || !minimumForm || !publishForm) return;
    var panels = Array.from(dialog.querySelectorAll('[data-ap-panel]'));
    var current = {raw: null, packages: []}, active = null, origin, feedbackTimer, page = 1, criteria = {};

    function say(id, message) {
      var target = get(id);
      target.textContent = message;
      target.hidden = !message;
    }
    function link(action, label, id) {
      return '<button class="ap-link' + (action === 'update-version' ? ' ap-update' : '') + '" type="button" data-ap-action="' + action + '" data-ref="' + escape(id) + '">' + label + '</button>';
    }
    function pill(message, extra) { return '<span class="ap-tag' + (extra || '') + '">' + escape(message) + '</span>'; }
    function render() {
      var keyword = (criteria.keyword || '').toLowerCase();
      var found = current.packages.filter(function (pkg) {
        return (!keyword || (pkg.name + ' ' + pkg.id).toLowerCase().includes(keyword)) &&
          (!criteria.platform || pkg.platform === criteria.platform) &&
          (!criteria.status || pkg.status === criteria.status);
      });
      var total = Math.max(1, Math.ceil(found.length / pageSize));
      page = Math.min(page, total);
      rows.innerHTML = found.slice((page - 1) * pageSize, page * pageSize).map(function (pkg) {
        var release = published(pkg, pkg.currentVersion);
        var minimum = requiresChannelPackaging(pkg) ? (pkg.minCompatibleVersion ? pill(pkg.minCompatibleVersion, ' is-minimum ap-code') : '未设置') : '不适用';
        var actions = link('update-version', release ? '更新版本' : (pkg.versions.length ? '继续首发' : '新增版本'), pkg.id) +
          link('versions', '版本管理', pkg.id) + link('edit', '编辑名称', pkg.id);
        if (requiresChannelPackaging(pkg) && release && pkg.status === 'published') actions += link('minimum', '设置最低版本', pkg.id);
        var publishStatus = release ? pill('已发布', ' is-live') : pill('未发布');
        return '<tr><td><strong>' + escape(pkg.name) + '</strong><span class="ap-sub ap-code">' + escape(pkg.id) + '</span></td>' +
          '<td>' + escape(typeLabels[pkg.type] || pkg.type) + '<span class="ap-sub">' + escape(pkg.platform) + '</span></td>' +
          '<td>' + (release ? '<strong class="ap-code">' + escape(release.version) + '</strong>' : '<span class="ap-muted">—</span>') + '</td>' +
          '<td>' + minimum + '</td><td>' + publishStatus + '</td>' +
          '<td class="ap-code">' + escape(pkg.updatedAt || '—') + '</td><td><div class="ap-actions">' + actions + '</div></td></tr>';
      }).join('') || '<tr><td class="ap-empty" colspan="7">没有符合条件的母包，请调整筛选条件。</td></tr>';
      get('ap-count').textContent = '共 ' + found.length + ' 个包 · 第 ' + page + ' / ' + total + ' 页';
      get('ap-previous').disabled = page === 1;
      get('ap-next').disabled = page === total;
    }
    function load() {
      try {
        current = readCatalog();
        say('ap-storage-error', '');
      } catch (error) {
        current = {raw: null, packages: seed()};
        say('ap-storage-error', '无法读取本地包目录，当前显示演示数据。保存前请检查浏览器存储是否可用。');
      }
      render();
    }
    function announce(message) {
      say('ap-feedback', message);
      window.clearTimeout(feedbackTimer);
      feedbackTimer = window.setTimeout(function () { say('ap-feedback', ''); }, 4200);
    }
    function lookup(id) { return current.packages.find(function (pkg) { return pkg.id === id; }); }
    function begin(pkg, trigger) {
      active = {raw: current.raw, packageId: pkg ? pkg.id : '', version: '', fromList: false, pendingRelease: null};
      if (!dialog.open) origin = trigger;
    }
    function show(panel, title, pkg, focus) {
      dialog.classList.toggle('is-wide', panel === 'versions');
      panels.forEach(function (node) { node.hidden = node.dataset.apPanel !== panel; });
      get('ap-dialog-title').textContent = title;
      get('ap-dialog-meta').textContent = pkg ? pkg.name + ' · ' + pkg.id : '';
      say('ap-dialog-error', '');
      if (!dialog.open) dialog.showModal();
      if (focus) focus.focus();
    }
    function save(change) {
      var fresh;
      try { fresh = readCatalog(); } catch (error) { throw new Error('无法读取包目录，当前修改尚未保存。'); }
      if (fresh.raw !== active.raw) throw new Error('其他页面已更新包目录。当前输入仍保留，请核对后关闭并重新打开。');
      var pkg = fresh.packages.find(function (item) { return item.id === active.packageId; });
      if (active.packageId && !pkg) throw new Error('此包已不存在，请关闭窗口后重试。');
      var result = change(fresh.packages, pkg);
      var raw = JSON.stringify({schemaVersion: 1, packages: fresh.packages});
      try { window.localStorage.setItem(STORAGE_KEY, raw); } catch (error) { throw new Error('保存失败，请检查浏览器存储权限。当前输入仍保留。'); }
      current = {raw: raw, packages: fresh.packages};
      active.raw = raw;
      say('ap-storage-error', '');
      render();
      return result;
    }
    function openPackage(pkg, trigger) {
      begin(pkg, trigger);
      packageForm.reset();
      packageForm.elements.name.value = pkg ? pkg.name : '';
      packageForm.elements.category.disabled = !!pkg;
      get('ap-category-field').hidden = !!pkg;
      show('package', pkg ? '编辑包名称' : '新增包', pkg, packageForm.elements.name);
    }
    function openVersions(pkg, message) {
      active.fromList = false;
      active.pendingRelease = null;
      versionRows.innerHTML = pkg.versions.slice().sort(function (a, b) { return compareVersions(b.version, a.version); }).map(function (item) {
        var finished = item.status === 'published';
        var meta = item.fileName ? '<span class="ap-break">' + escape(item.fileName) + '</span>' : '—';
        if (item.url) meta += '<details class="ap-address"><summary>查看地址</summary><code>' + escape(item.url) + '</code></details>';
        return '<tr><td class="ap-code"><strong>' + escape(item.version) + '</strong></td><td>' + meta + '</td>' +
          '<td class="ap-break">' + escape(item.notes || '—') + '</td><td>' + (finished ? pill(item.version === pkg.currentVersion ? '当前版本' : '已发布', ' is-live') : pill('草稿')) + '</td>' +
          '<td class="ap-code">' + escape(item.publishedAt || '—') + '</td><td>' + (finished ? '—' : '<div class="ap-actions">' + link('edit-version', '编辑', item.version) + link('publish', '发布', item.version) + '</div>') + '</td></tr>';
      }).join('') || '<tr><td class="ap-empty" colspan="6">尚无版本，新增版本后可保存草稿或发布。</td></tr>';
      say('ap-version-feedback', message || '');
      show('versions', '版本管理', pkg, dialog.querySelector('[data-ap-action="new-version"]'));
    }
    function openVersion(pkg, versionNumber) {
      var item = pkg.versions.find(function (entry) { return entry.version === versionNumber && entry.status === 'draft'; });
      if (versionNumber && !item) return;
      active.version = item ? versionNumber : '';
      active.pendingRelease = null;
      versionForm.reset();
      versionForm.elements.version.value = item ? item.version : '';
      versionForm.elements.fileName.value = item ? item.fileName || '' : '';
      versionForm.elements.downloadUrl.value = item ? item.url || '' : '';
      versionForm.elements.notes.value = item ? item.notes || '' : '';
      get('ap-file-label').textContent = pkg.platform === 'PWA' ? '入口名称' : '安装文件名称';
      get('ap-url-label').textContent = pkg.platform === 'PWA' ? '入口地址' : '安装文件地址';
      var release = published(pkg, pkg.currentVersion);
      get('ap-version-current').textContent = release ? '当前发布版本：' + release.version : '';
      showVersionForm(pkg, versionForm.elements.version);
    }
    function showVersionForm(pkg, focus) {
      show('version', active.version ? '编辑版本草稿' : (pkg.currentVersion ? '更新版本' : '新增版本'), pkg, focus);
    }
    function openPublish(pkg, item, pendingRelease) {
      validatePublication(pkg, item);
      active.pendingRelease = pendingRelease || null;
      if (!pendingRelease) active.version = item.version;
      get('ap-publish-summary').textContent = '发布 ' + item.version + ' 后，B 端' + (requiresChannelPackaging(pkg) ? '将使用此版本进行后续打包。' : '可使用此版本。');
      get('ap-publish-minimum').textContent = '最低兼容版本维持：' + (requiresChannelPackaging(pkg) ? pkg.minCompatibleVersion || '未设置' : '不适用') + '。';
      get('ap-cancel-publish').textContent = pendingRelease ? '返回编辑' : '取消';
      show('publish', '确认发布版本', pkg, publishForm.querySelector('[type="submit"]'));
    }
    function openMinimum(pkg, trigger) {
      var choices = minimumChoices(pkg);
      if (!choices.length) return;
      begin(pkg, trigger);
      var select = get('ap-minimum-select');
      select.innerHTML = '<option value="">不设置</option>' + choices.map(function (item) {
        return '<option value="' + escape(item.version) + '">' + escape(item.version) + (item.version === pkg.currentVersion ? '（当前版本）' : '') + '</option>';
      }).join('');
      select.value = pkg.minCompatibleVersion || '';
      get('ap-minimum-current').textContent = '当前发布版本：' + pkg.currentVersion;
      show('minimum', '设置最低兼容版本', pkg, select);
    }
    function bindSave(form, submit) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!active) return;
        say('ap-dialog-error', '');
        try { submit(event); } catch (error) { say('ap-dialog-error', error.message || '保存未成功，请重试。'); }
      });
    }
    bindSave(packageForm, function () {
      var creating = !active.packageId, values = inputValues(packageForm);
      var pkg = save(function (items) { return applyPackage(items, active.packageId, values); });
      if (creating) { active.packageId = pkg.id; openVersions(pkg, '包已新增，发布第一个版本后可供 B 端使用。'); }
      else { dialog.close(); announce('包名称已保存。'); }
    });
    bindSave(versionForm, function (event) {
      var values = inputValues(versionForm);
      if (event.submitter === get('ap-review-release')) {
        var pkg = lookup(active.packageId);
        if (!pkg) throw new Error('此包已不存在，请关闭窗口后重试。');
        var candidate = Object.assign({}, pkg, {versions: pkg.versions.slice()});
        var item = applyVersion(candidate, active.version, values);
        openPublish(pkg, item, values);
        return;
      }
      save(function (items, pkg) { applyVersion(pkg, active.version, values); });
      openVersions(lookup(active.packageId), '版本草稿已保存。要更新当前版本，请在草稿所在行点击「发布」。');
    });
    bindSave(publishForm, function () {
      var version = save(function (items, pkg) {
        var pending = active.pendingRelease;
        var version = pending ? applyVersion(pkg, active.version, pending).version : active.version;
        publishVersion(pkg, version);
        return version;
      });
      openVersions(lookup(active.packageId), '版本 ' + version + ' 已发布。');
    });
    bindSave(minimumForm, function () {
      var value = get('ap-minimum-select').value;
      save(function (items, pkg) { applyMinimum(pkg, value); });
      dialog.close();
      announce(value ? '最低兼容版本已保存为 ' + value + '。' : '最低兼容版本已取消。');
    });
    filters.addEventListener('submit', function (event) { event.preventDefault(); criteria = inputValues(filters); page = 1; render(); });
    filters.addEventListener('reset', function () { criteria = {}; page = 1; render(); });
    dialog.addEventListener('close', function () {
      active = null;
      if (origin && origin.isConnected) origin.focus();
      else get('ap-add').focus();
      origin = null;
    });
    app.addEventListener('click', function (event) {
      var target = event.target.closest('[data-ap-action]');
      if (!target || target.disabled) return;
      var action = target.dataset.apAction, ref = target.dataset.ref;
      var pkg = lookup(active ? active.packageId : ref);
      if (action === 'previous' || action === 'next') { page += action === 'next' ? 1 : -1; render(); }
      else if (action === 'create') openPackage(null, target);
      else if (action === 'close') dialog.close();
      else if (pkg) {
        if (action === 'edit') openPackage(pkg, target);
        else if (action === 'update-version') {
          begin(pkg, target);
          active.fromList = true;
          var firstDraft = !pkg.currentVersion && pkg.versions.find(function (item) { return item.status === 'draft'; });
          openVersion(pkg, firstDraft ? firstDraft.version : '');
        }
        else if (action === 'versions') { begin(pkg, target); openVersions(pkg); }
        else if (action === 'minimum') openMinimum(pkg, target);
        else if (action === 'new-version' || action === 'edit-version') openVersion(pkg, ref || '');
        else if (action === 'cancel-version') {
          if (active.fromList) dialog.close();
          else openVersions(pkg);
        }
        else if (action === 'cancel-publish') {
          if (active.pendingRelease) {
            active.pendingRelease = null;
            showVersionForm(pkg, get('ap-review-release'));
          } else openVersions(pkg);
        }
        else if (action === 'publish') {
          var item = pkg.versions.find(function (entry) { return entry.version === ref && entry.status === 'draft'; });
          if (!item) return;
          try { openPublish(pkg, item); } catch (error) { say('ap-dialog-error', error.message); }
        }
      }
    });
    window.addEventListener('storage', function (event) { if (event.key === STORAGE_KEY || event.key === null) load(); });
    load();
    get('ap-add').disabled = false;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
