// Outlook add-in: makes a ToDo task from the open email. It talks only to the server it
// was loaded from (POST /api/share) with a share key, which can add tasks and nothing else.
(function () {
  'use strict';
  var KEY = 'todoShareKey';
  var $ = function (id) { return document.getElementById(id); };
  var status = function (text, kind) { var s = $('status'); s.textContent = text || ''; s.className = kind || ''; };

  function getKey() {
    try {
      var v = Office.context.roamingSettings.get(KEY);
      if (v) return v;
    } catch (e) { /* not in Outlook */ }
    try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; }
  }
  function setKey(v, done) {
    try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* blocked */ }
    try {
      if (v) Office.context.roamingSettings.set(KEY, v); else Office.context.roamingSettings.remove(KEY);
      Office.context.roamingSettings.saveAsync(function () { done && done(); });
    } catch (e) { done && done(); }
  }

  function api(path, key, body) {
    return fetch('/api' + path, {
      method: body ? 'POST' : 'GET',
      headers: Object.assign({ authorization: 'Bearer ' + key }, body ? { 'content-type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401) throw Object.assign(new Error('This share key was revoked. Paste a new one.'), { revoked: true });
        if (!res.ok) throw new Error(data.error || 'ToDo answered ' + res.status + '.');
        return data;
      });
    }, function () { throw new Error('Could not reach your ToDo server.'); });
  }

  function bodyText() {
    return new Promise(function (resolve) {
      var item = Office.context.mailbox.item;
      item.body.getAsync(Office.CoercionType.Text, function (r) {
        resolve(r.status === Office.AsyncResultStatus.Succeeded ? r.value : '');
      });
    });
  }

  function notesFor(item, text) {
    var from = item.from ? (item.from.displayName ? item.from.displayName + ' <' + item.from.emailAddress + '>' : item.from.emailAddress) : '';
    var when = item.dateTimeCreated ? new Date(item.dateTimeCreated).toLocaleString() : '';
    var head = ['Email: ' + (item.subject || '(no subject)'), from && 'From: ' + from, when && 'Received: ' + when].filter(Boolean).join('\n');
    var clean = (text || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    if (clean.length > 4000) clean = clean.slice(0, 4000) + '…';
    return clean ? head + '\n\n' + clean : head;
  }

  function showSetup(message) {
    $('add').hidden = true;
    $('setup').hidden = false;
    status(message || '', message ? 'err' : '');
    $('key').focus();
  }

  function showAdd() {
    var item = Office.context.mailbox.item;
    $('setup').hidden = true;
    $('add').hidden = false;
    $('title').value = item && item.subject ? item.subject.replace(/^((re|fw|fwd|aw|wg)\s*:\s*)+/i, '') : '';
    $('save').disabled = false;
    status('');
    $('title').focus();
  }

  Office.onReady(function () {
    $('setup').addEventListener('submit', function (e) {
      e.preventDefault();
      var key = $('key').value.trim().replace(/^Bearer\s+/i, '');
      status('Checking the key…');
      api('/share/check', key).then(function () { setKey(key, showAdd); }, function (err) { status(err.message, 'err'); });
    });

    $('add').addEventListener('submit', function (e) {
      e.preventDefault();
      var item = Office.context.mailbox.item;
      var title = $('title').value.trim();
      if (!title) return status('Type a name for the task.', 'err');
      $('save').disabled = true;
      status('Adding…');
      ($('body').checked ? bodyText() : Promise.resolve(''))
        .then(function (text) { return api('/share', getKey(), { title: title, notes: notesFor(item, text), source: 'Outlook' }); })
        .then(function () { status('Added to your Inbox.', 'ok'); }, function (err) {
          $('save').disabled = false;
          if (err.revoked) { setKey('', function () { showSetup(err.message); }); } else status(err.message, 'err');
        });
    });

    $('forget').addEventListener('click', function (e) { e.preventDefault(); setKey('', function () { showSetup(); }); });

    // Opening another email with the pane pinned: start again for that one.
    try { Office.context.mailbox.addHandlerAsync(Office.EventType.ItemChanged, function () { if (getKey()) showAdd(); }); } catch (e) { /* pane not pinnable here */ }

    if (getKey()) showAdd(); else showSetup();
  });
})();
