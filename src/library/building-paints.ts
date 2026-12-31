import type { StyleId } from '../styles.js';

/** The colours that each style paints its buildings with, by the letters of the set that it has: walls, roofs, timber, cloth, glass and gold, mostly the light of each first. `k` and `K` are what is lit. */
export const BUILDING_PAINTS: Readonly<Record<StyleId, Readonly<Record<string, string>>>> = {
  medieval: {
    o: '#241d22', W: '#e6e1d6', w: '#c9c2b4', s: '#98917f', u: '#6f695f', C: '#f3e6c8', c: '#dcc79d', e: '#b89f74', I: '#cf8d6c', i: '#b06a4e', j: '#874a35',
    T: '#a9713f', t: '#7c4f2b', n: '#543319', N: '#3a2415', B: '#8fa9cc', b: '#5f7ca8', d: '#43597f', R: '#d98266', r: '#b8492f', x: '#84301f', P: '#a894d6',
    p: '#7862ad', q: '#523f82', G: '#9fd0b2', g: '#63a083', h: '#42735f', A: '#e8706a', a: '#c23a3a', M: '#7fb0e6', m: '#3b6fb5', z: '#6fd3e6', y: '#f0c04e',
    Y: '#c48f2a', k: '#ffd98a', K: '#fff3c4', S: '#d9b98a', v: '#b08d5c', L: '#8fc26a', l: '#568a44', E: '#241d22', F: '#f0c04e', H: '#f0c04e',
  },
  eastern: {
    o: '#1b2030', W: '#d8d4ca', w: '#b8b3a8', s: '#8c877e', u: '#68645e', C: '#f6efdf', c: '#d8ccb4', e: '#a89c88', B: '#8ea2bc', b: '#667a98', d: '#4f617e',
    D: '#36445e', R: '#d8a468', r: '#b07844', q: '#8c5a34', Q: '#5e3a26', I: '#d8584c', i: '#a83c2e', j: '#742822', T: '#b07c50', t: '#7e5436', n: '#543526',
    N: '#2a2028', A: '#f07860', a: '#c8403a', M: '#7fa8dc', m: '#3f6fa8', y: '#f0c65a', Y: '#b8843a', k: '#ffdf90', K: '#fff3c8', z: '#8cc8e0', Z: '#4a88b4',
    P: '#cc8058', p: '#a45a3c', J: '#6e3a28', L: '#8cb860', l: '#57864a', h: '#3c6040', S: '#e0c48c', v: '#b8965c', E: '#8a6c44', x: '#b83c20',
  },
  xianxia: {
    o: '#17323c', W: '#ffffff', w: '#dfeaec', s: '#aac2ca', u: '#7f9ca6', C: '#ffffff', c: '#e2eeea', e: '#b4c8cc', B: '#a8ecd8', b: '#5cc4ae', d: '#389c90',
    D: '#24706e', R: '#d4e8ff', r: '#90b8e8', q: '#6890cc', Q: '#446aa4', I: '#fff0c8', i: '#e8c078', j: '#b0843c', T: '#d0a478', t: '#a07858', n: '#70544c',
    N: '#1f4450', A: '#ffb070', a: '#e0703c', M: '#9cd8f4', m: '#4a94c8', y: '#ffd96a', Y: '#d09a3c', k: '#ffe9a0', K: '#fffbe0', z: '#b0f0fa', Z: '#5cb8d4',
    P: '#f0b478', p: '#c88048', J: '#885038', L: '#a4e09c', l: '#5cb47c', h: '#347c64', S: '#f0dcac', v: '#ccac78', E: '#9c8058', x: '#d85c30',
  },
  oasis: {
    o: '#4f2f1c', W: '#fdf0d0', w: '#ecd29c', s: '#c49c60', u: '#9a7444', C: '#f2d8a4', c: '#dcb478', e: '#b0834c', I: '#e0a070', i: '#bc7448', j: '#8a4c30',
    T: '#b07c48', t: '#805030', n: '#5a3520', N: '#3e2418', B: '#a8ecf0', b: '#4cb4cc', d: '#2f8cac', R: '#e8a468', r: '#c87844', x: '#8c4a2a', P: '#a8c8f0',
    G: '#a8ecf0', g: '#4cb4cc', h: '#2787a6', A: '#f07c5c', a: '#c8442f', M: '#8fdce8', m: '#2f86b8', z: '#7fe0ea', y: '#ffd45a', Y: '#c88c30', k: '#ffd98a',
    K: '#fff6e2', S: '#e8cc90', v: '#bc9458', L: '#90b858', l: '#568044',
  },
  steampunk: {
    o: '#24191a', W: '#cb8468', w: '#a85a42', s: '#78402f', u: '#54291f', C: '#e2cba6', c: '#bd9d78', e: '#8c6e52', I: '#aaa8b4', i: '#7e7b8a', j: '#56525f',
    T: '#a8743c', t: '#7c5030', n: '#543420', N: '#331f16', B: '#8e8894', b: '#6a6472', d: '#4f4958', R: '#d8955c', r: '#a8643a', x: '#6e3a22', P: '#9ad0b8',
    p: '#559c8a', q: '#356a62', G: '#f4d088', g: '#d8a24c', h: '#966428', A: '#d8745a', a: '#a03c30', M: '#7fb8b0', m: '#3f7a78', z: '#8fd8d0', y: '#ffd070',
    Y: '#b87a28', k: '#ffe08a', K: '#fff6d8', S: '#c8a878', v: '#98764c', L: '#8ea860', l: '#5c7844', E: '#ffd070', F: '#3f7a78', H: '#8fd8d0',
  },
  western: {
    o: '#2e1d13', W: '#f4e2be', w: '#dcc096', s: '#ac8a60', u: '#7e5e3e', C: '#fbf4e4', c: '#ddcfb4', e: '#b0a084', I: '#cf8a5c', i: '#a8623a', j: '#74412a',
    T: '#b88048', t: '#8a5a34', n: '#5c3820', N: '#3a2216', B: '#b9b4ac', b: '#8f8a84', d: '#69645e', R: '#d0705a', r: '#a8322c', x: '#6e1f1e', P: '#b98a5c',
    p: '#8a5a3a', q: '#5c3a26', G: '#b4d0c0', g: '#7fa294', h: '#567468', A: '#e07060', a: '#b23c2c', M: '#7aa8c8', m: '#3f6890', z: '#8cc0cc', y: '#f2c65a',
    Y: '#b88430', k: '#ffdf90', K: '#fff3c8', S: '#e8cc88', v: '#b8965a', L: '#a8b468', l: '#748044', E: '#f2c65a', F: '#3f6890', H: '#8cc0cc',
  },
  modern: {
    o: '#1e2733', W: '#ffffff', w: '#dcdfe0', s: '#a9b1b8', C: '#e4d2b8', c: '#c4a88a', e: '#947a62', B: '#c4ccd2', b: '#98a2aa', d: '#6e7882', D: '#4a545e',
    z: '#c0e8fa', Z: '#7cbce4', f: '#4a84b4', N: '#26303e', A: '#f47a6c', a: '#e2483a', M: '#7cb0f0', m: '#2f6fd0', E: '#b8443a', y: '#f4c95a', Y: '#c08c30',
    k: '#ffe08a', K: '#fff6d0', G: '#a4b070', g: '#74844a', j: '#4c5a34', L: '#8cc868', l: '#4f9a4c', h: '#35703e', T: '#b8824c', t: '#8a5a34', n: '#5c3c28',
    S: '#d8c49c', v: '#a89468', x: '#e87030',
  },
  cyberpunk: {
    o: '#0c0a1c', W: '#7c7cc0', w: '#504e8c', s: '#34325f', C: '#6a4a8c', c: '#48306a', e: '#30204c', B: '#7886ac', b: '#505c84', d: '#384062', D: '#262c48',
    z: '#6fe0f0', Z: '#2a7ea4', f: '#1c4a6c', N: '#14122a', A: '#ff8ad8', a: '#ff4ab4', M: '#8cf8f8', m: '#30c8e0', E: '#5af0f0', y: '#ffe07a', Y: '#d8a040',
    k: '#ffe07a', K: '#fff8d0', G: '#6a9ac0', g: '#3c5c8c', j: '#283c64', L: '#7cf0a0', l: '#2cb478', h: '#1c6c5c', T: '#8a6a98', t: '#5c4470', n: '#3a2c50',
    S: '#9a96ac', v: '#686a8c', x: '#ff4a6a',
  },
  space: {
    o: '#1c2536', W: '#ffffff', w: '#dce5ef', s: '#a3b1c6', C: '#c4d0e2', c: '#98a8c2', e: '#6c7c9a', B: '#b9c5d6', b: '#8391a9', d: '#5c6a84', D: '#3c4860',
    z: '#b0f6ff', Z: '#4fc8e0', f: '#2a86ac', N: '#222e44', A: '#ffb070', a: '#e58a3c', M: '#8cecf8', m: '#2f9fc4', E: '#5fe0ee', y: '#ffd76a', Y: '#c8903a',
    k: '#ffe08a', K: '#fffbe0', G: '#dce5ef', g: '#9cb0cc', j: '#68809c', L: '#a0e8a0', l: '#4cb47c', h: '#2f7c64', T: '#a8b4c4', t: '#74829a', n: '#4c5a74',
    S: '#c3cfdc', v: '#8d9cb0', x: '#ff7a3c',
  },
  colony: {
    o: '#2a2a30', W: '#ffffff', w: '#e9e6df', s: '#b8b4aa', C: '#e8d0b0', c: '#c8a888', e: '#987a60', B: '#cfccc4', b: '#a4a19a', d: '#7a7770', D: '#53514e',
    z: '#d4f4ff', Z: '#74c0dc', f: '#3f86a4', N: '#33333c', A: '#ffb468', a: '#e57a2c', M: '#94b8e8', m: '#3a5aa8', E: '#e58a3c', y: '#ffd76a', Y: '#c08a34',
    k: '#ffe08a', K: '#fff8d8', G: '#f0c090', g: '#d09058', j: '#98623c', L: '#94d070', l: '#4c9450', h: '#2c6a3c', T: '#c89060', t: '#98643c', n: '#684428',
    S: '#d8bc98', v: '#a98f78', x: '#e85c2c',
  },
  wasteland: {
    o: '#2b1a14', W: '#c8c4b8', w: '#a39d8e', s: '#797265', u: '#554c44', C: '#e4d8bc', c: '#c4b494', e: '#94836a', I: '#d8906c', i: '#a85a38', j: '#6f3c28',
    T: '#a07c54', t: '#745438', n: '#4e3626', N: '#2f1f18', B: '#b4bebc', b: '#8a9698', d: '#646f72', R: '#f0a878', r: '#c06c3e', x: '#80402a', P: '#a8b084',
    p: '#74845a', q: '#4c583c', G: '#d8a07c', g: '#a8643f', h: '#6c4430', A: '#f08060', a: '#d04834', M: '#9cc0b8', m: '#55807c', z: '#9ccfc0', y: '#ffcb6a',
    Y: '#b8803a', k: '#ffcb6a', K: '#ffeebc', S: '#d0b888', v: '#987c54', L: '#a0a45c', l: '#6c763c', E: '#ffcb6a', F: '#55807c', H: '#9ccfc0',
  },
  gothic: {
    o: '#15121e', W: '#c2bdcc', w: '#9a95ac', s: '#6c6782', u: '#4c475f', C: '#b9adb8', c: '#8f8494', e: '#655c70', I: '#94707e', i: '#6e4e60', j: '#4a3446',
    T: '#7a5c4c', t: '#574038', n: '#3c2b2a', N: '#241a20', B: '#9d95c0', b: '#746c9a', d: '#575078', R: '#a8586e', r: '#7c2f48', x: '#541c34', P: '#8fa0c8',
    p: '#5c6c9c', q: '#3e4870', G: '#9ab8b4', g: '#5f8484', h: '#3f5c62', A: '#e8506a', a: '#a83048', M: '#6fa8e8', m: '#3f62a0', z: '#6fa8e8', y: '#f0c45a',
    Y: '#a8782e', k: '#ffc860', K: '#ffe6a8', S: '#b4a284', v: '#847460', L: '#6f9068', l: '#41604a', E: '#15121e', F: '#f0c45a', H: '#f0c45a',
  },
  infernal: {
    o: '#160a12', W: '#927a88', w: '#6a4e5e', s: '#483240', u: '#2e1f2a', C: '#c4a490', c: '#8c6860', e: '#563c42', I: '#9c5450', i: '#74343c', j: '#4a1f2a',
    T: '#7c5548', t: '#5a3a38', n: '#3c2428', N: '#1f1018', B: '#cc6c76', b: '#9c2c3a', d: '#74202c', R: '#e07a4c', r: '#b0442c', x: '#7c2418', P: '#9a84b0',
    p: '#5e4a76', q: '#3c2e50', G: '#efe2c4', g: '#bfae8e', h: '#8a785e', A: '#ff8a4a', a: '#d04420', M: '#c078c8', m: '#6e3a80', z: '#ff8a2c', y: '#ffc04a',
    Y: '#c8601c', k: '#ff9a3c', K: '#ffe08a', S: '#d8c8a4', v: '#9c8868', L: '#a8705c', l: '#6c3c40', E: '#ffc04a', F: '#6e3a80', H: '#ff8a2c',
  },
  ironfaith: {
    o: '#11141c', W: '#a4b1be', w: '#74818f', s: '#505c6c', u: '#384250', C: '#e9dfc4', c: '#b8ac8e', e: '#837862', I: '#96908a', i: '#6a6664', j: '#484648',
    T: '#8c7044', t: '#644c30', n: '#443424', N: '#241c1a', B: '#6c7c90', b: '#4a586a', d: '#344050', R: '#b8584c', r: '#8a2c34', x: '#561a22', P: '#d8b468',
    p: '#a07a3a', q: '#6a4c28', G: '#ffd880', g: '#cfa650', h: '#846430', A: '#d8645c', a: '#a82c34', M: '#d8ccb0', m: '#8c8064', z: '#e06a50', y: '#ffc861',
    Y: '#b87428', k: '#ffd070', K: '#ffeeb8', S: '#b0a488', v: '#7c7058', L: '#7c8c6c', l: '#505e4c', E: '#ffc861', F: '#8c8064', H: '#e06a50',
  },
};
