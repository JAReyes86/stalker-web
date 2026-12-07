import {PdaAudio} from './pda-audio.js';

export function initPdaFeedback(doc = document, win = window) {
  const device = doc.querySelector('.device');
  const toggle = doc.getElementById('sfx-toggle');
  const audio = new PdaAudio(win);
  let timer;
  const active = () => doc.visibilityState === 'visible' && doc.hasFocus();
  const sync = () => {
    device.dataset.power = active() ? 'online' : 'standby';
    if (!active()) {
      device.classList.remove('pda-activity');
      win.clearTimeout(timer);
      audio.silence();
    }
  };
  const renderToggle = () => {
    toggle.textContent = `SFX ${audio.enabled ? 'ON' : 'OFF'}`;
    toggle.setAttribute('aria-pressed', String(audio.enabled));
    toggle.title = `PDA sound effects ${audio.enabled ? 'on' : 'off'}`;
  };
  const feedback = (kind = 'click') => {
    if (!active()) return;
    device.classList.add('pda-activity');
    // Restart only the LED animations, without changing geometry.
    for (const led of device.querySelectorAll('[data-pda-activity]')) {
      for (const animation of led.getAnimations?.() || []) animation.currentTime = 0;
    }
    win.clearTimeout(timer);
    timer = win.setTimeout(() => device.classList.remove('pda-activity'), 220);
    if (kind !== 'activity') audio.play(kind);
  };
  const unlock = event => { if (event.isTrusted && active()) audio.unlock(); };
  doc.addEventListener('pointerdown', unlock, true);
  doc.addEventListener('keydown', unlock, true);
  doc.addEventListener('touchstart', unlock, true);
  doc.addEventListener('visibilitychange', sync);
  win.addEventListener('focus', sync);
  win.addEventListener('blur', sync);
  win.addEventListener('pagehide', () => audio.silence());
  win.addEventListener('pageshow', sync);
  toggle.addEventListener('click', () => {
    audio.setEnabled(!audio.enabled);
    renderToggle();
    feedback();
  });
  // Delegation includes dynamically rendered copy/pin/remove controls.
  doc.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || button === toggle) return;
    const action = button.matches('[role=tab], [data-dice], #generate-npc, #radio-remove') || (button.form && button.type === 'submit');
    // Even an invalid form or a reselected tab registers a hardware light flash.
    feedback(action ? 'activity' : 'click');
  }, true);
  doc.addEventListener('change', event => { if (event.target.matches('select:not(#radio-station)')) feedback(); });
  sync();
  renderToggle();
  const volume = doc.getElementById('sfx-volume');
  if (volume) {
    volume.value = String(Math.round(audio.volume * 100));
    const segments = doc.getElementById('sfx-volume-segments'), output = doc.getElementById('sfx-volume-value');
    const syncVolume = () => { output.textContent = `${volume.value}%`; [...segments.children].forEach((button, index) => button.classList.toggle('active', Number(volume.value) >= (index + 1) * 10)); audio.setVolume(Number(volume.value) / 100); };
    const setVolume = value => { volume.value = String(Math.max(0, Math.min(100, value))); syncVolume(); };
    for (let i = 1; i <= 10; i++) { const button = doc.createElement('button'); button.type = 'button'; button.className = 'radio-volume-segment'; button.setAttribute('aria-label', `Set sound effects volume to ${i * 10}%`); button.addEventListener('click', () => setVolume(i * 10)); segments.append(button); }
    doc.getElementById('sfx-volume-down').addEventListener('click', () => setVolume(Number(volume.value) - 10));
    doc.getElementById('sfx-volume-up').addEventListener('click', () => setVolume(Number(volume.value) + 10));
    volume.addEventListener('input', syncVolume); syncVolume();
  }
  for (const input of doc.querySelectorAll('[data-sfx-category]')) { const key = input.dataset.sfxCategory; input.checked = audio.categories[key]; input.addEventListener('change', () => audio.setCategory(key, input.checked)); }
  feedback.boot = () => audio.requestBoot();
  feedback.echo = signal => { if (active()) audio.playEcho(signal); };
  feedback.stopEcho = () => audio.stopEcho();
  return feedback;
}
