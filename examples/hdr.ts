import { frame, painter } from './filters.ts';

// #region hdr
const glow = document.createElement('canvas');
glow.style.cssText = 'position: absolute; left: 0; top: 0; pointer-events: none';
frame.append(glow);   // over the filters, under your markers

const option = document.createElement('label');
const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
option.append(box, ' HDR lights, best on an OLED screen. Turn them off if the dark turns grey or lights have a halo.');
document.body.append(option);

const hdrScreen = matchMedia('(dynamic-range: high)');
const offer = () => { option.hidden = !hdrScreen.matches; };
hdrScreen.addEventListener('change', offer);   // the window went to another screen, or HDR was turned on or off
offer();

const light = () => painter.setHdrLights(box.checked ? glow : null);   // { brightness: 5 } for five times as bright, not three
box.addEventListener('change', () => void light());
await light();
// #endregion

export { box, glow, light, option };
