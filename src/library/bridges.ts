import type { StyleId } from '../styles.js';
import type { TileBridge, TileRecipe } from '../tile-recipe.js';

const LAMPLIGHT = '#ffe08a';

/** How each style builds its bridges. */
const BRIDGES: Readonly<Record<StyleId, TileBridge>> = {
  medieval: {
    small: { form: 'planks', color: '#a8743f' },
    normal: { form: 'arches', color: '#b0a89b' },
    large: { form: 'arches', color: '#b9b2a5', trim: '#d9d2c2', roof: '#b5533c', lamp: LAMPLIGHT, inlay: '#a8553f', ends: 'turrets', piers: 'turrets' },
  },
  eastern: {
    small: { form: 'boats', color: '#b88350', trim: '#7d4c2c' },
    normal: { form: 'arches', color: '#c9c0ac', trim: '#c2452f' },
    large: { form: 'arches', color: '#d2c9b6', trim: '#c2452f', roof: '#5f7486', lamp: LAMPLIGHT, inlay: '#a89a80', ends: 'gates', middle: 'pavilion' },
  },
  xianxia: {
    small: { form: 'rope', color: '#c9b48c', trim: '#f2f7f4' },
    normal: { form: 'arches', color: '#e2ebe4' },
    large: { form: 'arches', color: '#e8f0ea', trim: '#8fd8cc', roof: '#3f9c96', lamp: '#fff2b0', inlay: '#8fd8cc', ends: 'gates', middle: 'pavilion' },
  },
  oasis: {
    small: { form: 'boats', color: '#c99c62', trim: '#8a5c34' },
    normal: { form: 'arches', color: '#c08d54', trim: '#fff0cc' },
    large: { form: 'arches', color: '#d0a066', trim: '#fff0cc', roof: '#2f93b0', lamp: LAMPLIGHT, inlay: '#2f93b0', ends: 'domes', middle: 'kiosk' },
  },
  steampunk: {
    small: { form: 'planks', color: '#8a6848' },
    normal: { form: 'arches', color: '#a05a45', trim: '#c8954f' },
    large: { form: 'truss', color: '#7d7480', trim: '#c08c40', lamp: LAMPLIGHT, ends: 'clocks' },
  },
  western: {
    small: { form: 'rope', color: '#b3824e', trim: '#d8bd8a' },
    normal: { form: 'beams', color: '#7f5532', trim: '#e0b888', planks: '#b98654' },
    large: { form: 'truss', color: '#7f5532', trim: '#5f3d26', planks: '#c89a64', roof: '#b5533c', lamp: LAMPLIGHT, ends: 'posts' },
  },
  modern: {
    small: { form: 'planks', color: '#b58a5a' },
    normal: { form: 'beams', color: '#b4b8ba', trim: '#e6e9e9' },
    large: { form: 'stays', color: '#d0d4d6', trim: '#f4f6f6', lamp: '#fff0c4', inlay: '#f2c53d' },
  },
  cyberpunk: {
    small: { form: 'planks', color: '#7d82a0' },
    normal: { form: 'beams', color: '#5a618c', trim: '#4ff0f0' },
    large: { form: 'cables', color: '#6a72a4', trim: '#ff6fb8', lamp: '#4ff0f0', inlay: '#4ff0f0', shines: '#ff6fb8', middle: 'signs' },
  },
  space: {
    small: { form: 'planks', color: '#a3b1c6' },
    normal: { form: 'beams', color: '#b9c5d6', trim: '#6ff2ff' },
    large: { form: 'stays', color: '#e3eaf3', trim: '#b9d8e8', lamp: '#6ff2ff', inlay: '#6ff2ff', shines: '#6ff2ff' },
  },
  colony: {
    small: { form: 'planks', color: '#aab1b8' },
    normal: { form: 'beams', color: '#d5d0c8', trim: '#f08a3c' },
    large: { form: 'truss', color: '#e4e1da', trim: '#f08a3c', lamp: '#fff2b0', ends: 'beacons' },
  },
  wasteland: {
    small: { form: 'rope', color: '#8f7350', trim: '#c8b088' },
    normal: { form: 'beams', color: '#8f8c84', trim: '#b8683e' },
    large: { form: 'truss', color: '#a8693f', trim: '#c07a4a', roof: '#b8483a', inlay: '#7f8a86', ends: 'scrap' },
  },
  gothic: {
    small: { form: 'planks', color: '#7d6250' },
    normal: { form: 'arches', color: '#8a8698' },
    large: { form: 'arches', color: '#8f8b9d', roof: '#474263', lamp: '#ffcf70', inlay: '#7a3348', ends: 'spires', piers: 'statues' },
  },
  infernal: {
    small: { form: 'rope', color: '#6b4a48', trim: '#2a1c22' },
    normal: { form: 'arches', color: '#5a4046' },
    large: { form: 'arches', color: '#5f454b', roof: '#8a2a2c', lamp: '#ffd76a', inlay: '#c8452c', ends: 'horns', piers: 'flags' },
  },
  ironfaith: {
    small: { form: 'planks', color: '#968c82' },
    normal: { form: 'beams', color: '#6c7a8b', trim: '#b99a56' },
    large: { form: 'truss', color: '#6c7a8b', trim: '#b99a56', roof: '#8f2f33', lamp: '#ffc861', inlay: '#8f2f33', ends: 'turrets', piers: 'flags' },
  },
};

/** The bridge of a style, on which one goes over on the ground of its `road`. */
export function bridgeOf(style: StyleId, { ground }: TileRecipe): TileRecipe {
  return { height: 3, liquid: false, ground, props: [], bridge: BRIDGES[style] };
}
