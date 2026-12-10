// Start screen: choose real or virtual servos, pick a cable, then a radar "finds friends".
import { h, clear, attempt, toast } from '../ui.js';
import { t, errorText } from '../i18n.js';
import { sound } from '../sound.js';
import { api, emit, metaOf, saveSettings, state } from '../state.js';
import { createMascot } from '../widgets/mascot.js';

export function mountConnect(root, { onConnected, autoSim = false }) {
  const view = h('div', { class: 'connect' });
  root.append(view);
  let quick = true;
  let disposed = false;

  function hero(mood = 'happy', text = t('connect.hello')) {
    const mascot = createMascot();
    mascot.setMood(mood);
    return h('div', { class: 'hero' }, mascot.el,
      h('div', { class: 'speech' }, h('p', {}, text)));
  }

  function showChoice() {
    clear(view).append(
      hero(),
      h('h1', { class: 'connect-title' }, t('connect.question')),
      h('div', { class: 'choice-row' },
        h('button', { class: 'choice choice-real', onclick: () => { sound('click'); showSerial(); } },
          h('span', { class: 'choice-emoji' }, '🔌'), h('strong', {}, t('connect.real.title')), h('span', {}, t('connect.real.desc'))),
        h('button', { class: 'choice choice-sim', onclick: () => { sound('click'); connect({ kind: 'sim' }); } },
          h('span', { class: 'choice-emoji' }, '🎮'), h('strong', {}, t('connect.sim.title')), h('span', {}, t('connect.sim.desc')))));
  }

  async function showSerial(showAll = false) {
    const allPorts = (await attempt(() => api('listPorts'))) ?? [];
    if (disposed) return;
    // Built-in /dev/ttyS* (Linux) or COM1 (Windows) are never the servo cable; hide them unless asked.
    const usbPorts = allPorts.filter((p) => p.isUsb);
    const ports = showAll || !usbPorts.length ? allPorts : usbPorts;
    const hidden = allPorts.length - ports.length;
    let selected = ports.find((p) => p.path === state.settings.lastPort)?.path ?? ports[0]?.path ?? '';
    const baud = h('select', { class: 'select', onchange: (e) => { state.settings.lastBaud = Number(e.target.value); } },
      (state.info?.bauds ?? [115200]).map((b) => h('option', { value: b, selected: b === Number(state.settings.lastBaud) }, `${b} bps`)));
    const list = h('div', { class: 'port-list' }, ports.length ? ports.map((p) => h('button', {
      class: `port ${p.path === selected ? 'active' : ''}`,
      onclick: (e) => {
        selected = p.path;
        list.querySelectorAll('.port').forEach((b) => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
        sound('click');
      },
    }, h('span', { class: 'port-emoji' }, p.isUsb ? '🔌' : '🧩'), h('strong', {}, p.path),
    h('span', { class: 'port-chip' }, [p.chip, p.serialNumber].filter(Boolean).join(' · ')))) : h('p', { class: 'muted' }, t('connect.noPorts')));
    const range = h('div', { class: 'seg-row' }, [true, false].map((q) => h('button', {
      class: `seg ${q === quick ? 'active' : ''}`,
      onclick: (e) => { quick = q; range.querySelectorAll('.seg').forEach((b) => b.classList.remove('active')); e.currentTarget.classList.add('active'); },
    }, q ? `⚡ ${t('connect.quick')}` : `🔭 ${t('connect.full')}`)));

    clear(view).append(
      hero('think', t('connect.port')),
      h('section', { class: 'panel serial-panel' },
        h('div', { class: 'panel-head' }, h('h2', {}, `🔌 ${t('connect.port')}`),
          h('button', { class: 'btn btn-small', onclick: () => { sound('click'); showSerial(showAll); } }, `🔄 ${t('connect.refresh')}`)),
        list,
        hidden ? h('button', { class: 'link-btn', onclick: () => showSerial(true) }, t('connect.more', { n: hidden })) : null,
        h('label', { class: 'field' }, h('span', {}, `⚡ ${t('connect.baud')}`), baud, h('small', { class: 'muted' }, t('connect.baudHint'))),
        h('div', { class: 'field' }, h('span', {}, `🔎 ${t('connect.range')}`), range),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', onclick: () => { sound('click'); showChoice(); } }, `← ${t('connect.back')}`),
          h('button', { class: 'btn btn-primary btn-big', disabled: !ports.length, onclick: () => {
            state.settings.lastPort = selected;
            saveSettings();
            connect({ kind: 'serial', path: selected, baud: Number(baud.value) });
          } }, `🔎 ${t('connect.go')}`))));
  }

  async function connect(options) {
    try {
      const info = await api('connect', options);
      state.connection = { kind: info.kind, label: info.label };
      emit('connection', state.connection);
      await scan(options.kind === 'sim' ? true : quick);
    } catch (error) {
      toast(errorText(error), 'error');
    }
  }

  async function scan(quickScan) {
    const bar = h('div', { class: 'progress-fill' });
    const status = h('p', { class: 'scan-status' }, '...');
    const friends = h('div', { class: 'friends' });
    const stopBtn = h('button', { class: 'btn', onclick: () => api('stopScan') }, `✋ ${t('scan.stop')}`);
    clear(view).append(
      h('div', { class: 'radar-wrap' }, h('div', { class: 'radar' }, h('div', { class: 'radar-sweep' }), h('div', { class: 'radar-dot' }))),
      status, h('div', { class: 'progress' }, bar), friends, h('div', { class: 'actions center' }, stopBtn));

    const seen = new Set();
    const off = window.playground.on('scan-progress', ({ id, done, total, found }) => {
      bar.style.width = `${(done / total) * 100}%`;
      status.textContent = t('scan.calling', { id });
      for (const fid of found) {
        if (seen.has(fid)) continue;
        seen.add(fid);
        sound('pop');
        friends.append(h('div', { class: 'friend-bubble' }, h('span', { class: 'friend-emoji' }, metaOf(fid).emoji),
          h('span', {}, `${t('scan.hello', { id: fid })} ${metaOf(fid).name}`)));
      }
    });
    const found = (await attempt(() => api('scan', { quick: quickScan }))) ?? [];
    off();
    if (disposed) return;
    bar.style.width = '100%';
    if (found.length) {
      sound('success');
      state.ids = found.map((f) => f.id);
      status.textContent = t('scan.found', { n: found.length });
      stopBtn.replaceWith(h('button', { class: 'btn btn-primary btn-big', onclick: () => onConnected() }, `▶ ${t('scan.play')}`));
      setTimeout(() => { if (!disposed) onConnected(); }, 1400);
      return;
    }
    sound('error');
    clear(view).append(
      hero('sad', t('scan.none')),
      h('section', { class: 'panel tips' }, h('h2', {}, `🧰 ${t('scan.none')}`),
        h('ol', {}, ['scan.tip1', 'scan.tip2', 'scan.tip3', 'scan.tip4'].map((k) => h('li', {}, t(k)))),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', onclick: async () => { await api('disconnect'); emit('connection', null); showSerial(); } }, `← ${t('connect.back')}`),
          h('button', { class: 'btn', onclick: () => scan(false) }, `🔭 ${t('scan.retry')}`),
          h('button', { class: 'btn btn-primary', onclick: () => connect({ kind: 'sim' }) }, `🎮 ${t('connect.sim.title')}`))));
  }

  if (autoSim) connect({ kind: 'sim' });
  else showChoice();
  return { unmount() { disposed = true; view.remove(); } };
}
