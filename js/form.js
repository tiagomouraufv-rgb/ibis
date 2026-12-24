// Forma do app conforme o aparelho: celular, tablet, desktop (Windows, DeX) e e-ink (Boox).
// Decide pela tela e pelo jeito de usar (dedo, caneta, mouse), não pelo nome do aparelho.
import * as S from './store.js';

let devCache = null;
// o Android avisa quando a configuração muda (DeX ligado, Fold aberto)
window.__devChanged = () => { devCache = null; applyForm(); };
export function deviceInfo() {
  if (devCache) return devCache;
  try { devCache = JSON.parse(window.AndroidBridge.deviceInfo()); } catch (e) { devCache = {}; }
  if (window.__fakeDevice) devCache = window.__fakeDevice;   // usado só nos testes
  return devCache;
}
export function isBoox() { const d = deviceInfo(); return /onyx|boox/i.test([d.manufacturer, d.brand, d.model].join(' ')); }

// no Boox o app abre direto na Biblioteca, e só ela
export const soBiblioteca = () => isBoox() || !!form.eink;

export const form = { form: 'tablet', eink: '', einkc: 0, fine: false };

export function detect(st) {
  const w = innerWidth;
  const fine = matchMedia('(pointer: fine)').matches;
  const d = deviceInfo();
  const einkOn = st.einkMode === 'on' || (st.einkMode !== 'off' && isBoox());
  let profile = '';
  if (einkOn) profile = st.einkProfile === 'bw' || st.einkProfile === 'color' ? st.einkProfile : (/colou?r|c\b|kaleido/i.test(String(d.model || '')) ? 'color' : 'bw');
  // DeX (Samsung) conta como computador mesmo com janela menor
  const f = w < 600 ? 'phone' : ((fine || d.dex) && w >= (d.dex ? 800 : 1000) && !einkOn ? 'desktop' : 'tablet');
  const einkc = profile ? Math.max(0, Math.min(3, st.einkContrast == null ? 2 : +st.einkContrast || 0)) : 0;
  return { form: f, eink: profile, einkc, fine };
}

export async function applyForm() {
  const st = await S.settings();
  const r = detect(st);
  const changed = r.form !== form.form || r.eink !== form.eink || r.einkc !== form.einkc;
  Object.assign(form, r);
  const de = document.documentElement;
  de.dataset.form = r.form;
  if (r.eink) de.dataset.eink = r.eink; else delete de.dataset.eink;
  if (r.eink && r.einkc) de.dataset.einkc = r.einkc; else delete de.dataset.einkc;
  if (changed) S.emit('form', form);
  return form;
}

export function watchForm() {
  let t = null;
  const go = () => { clearTimeout(t); t = setTimeout(applyForm, 120); };
  addEventListener('resize', go);
  try { matchMedia('(pointer: fine)').addEventListener('change', go); } catch (e) {}
  S.on('settings', go);
  return applyForm();
}
