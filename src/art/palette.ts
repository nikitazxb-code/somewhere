// Единая палитра игры. Новый цвет сначала добавляется сюда.
// Плоские приглушённые тона, тёмный контур.
export const PALETTE = {
  // Служебные
  outline: 0x1d1f21,
  bg: 0x1d1f21,
  shadow: 0x2a2c2e,
  white: 0xeee8d5,
  black: 0x101112,

  // Земля и растительность
  grassDark: 0x4f6b3a,
  grass: 0x5f7d45,
  grassLight: 0x748f52,
  dirt: 0x7a6248,
  dirtDark: 0x5e4a37,
  sand: 0xc2b07e,
  sandDark: 0xa89766,
  stone: 0x8a8a84,
  stoneDark: 0x6a6a66,
  stoneLight: 0xa8a8a0,
  waterDeep: 0x34586e,
  water: 0x46708a,
  waterLight: 0x6b93a8,
  leaf: 0x3e5a32,
  leafDark: 0x2f4527,
  leafLight: 0x56763f,
  bark: 0x5a4330,
  barkDark: 0x433224,
  flowerRed: 0xb8574a,
  flowerYellow: 0xd6b84e,
  flowerBlue: 0x7d8fc4,
  forestFloor: 0x485f35,
  forestFloorDark: 0x3c5130,
  hillGrass: 0x6d7f4a,
  hillGrassDark: 0x5c6c3f,
  mud: 0x55513a,
  mudDark: 0x45422f,
  bog: 0x4b5e50,
  bogLight: 0x5f7563,
  waste: 0x9c8a6a,
  wasteDark: 0x7e6d52,
  wasteLight: 0xb3a07c,
  rockGround: 0x77736b,
  rockGroundDark: 0x625f58,
  snow: 0xdfe3e0,
  snowShade: 0xb9c3c6,
  ford: 0x6a8f9a,
  pine: 0x35503c,
  pineDark: 0x263a2c,
  pineLight: 0x4a6a4f,
  deadWood: 0x6e5f50,
  deadWoodDark: 0x54483d,
  reed: 0x8c8a52,
  reedDark: 0x6b6a3e,

  // Герой
  skin: 0xe0b48e,
  skinShade: 0xc49572,
  hair: 0x6b4a2f,
  tunic: 0x4a6d8c,
  tunicShade: 0x3a566f,
  pants: 0x5c4f42,
  boots: 0x3e342b,
  eye: 0x1d1f21,

  // Эффекты и UI
  slash: 0xf2ecd8,
  dust: 0xb8ad94,
  uiPanel: 0x2b2d30,
  uiPanelLight: 0x3c3f43,
  uiBorder: 0x8c7a55,
  uiText: 0xeee8d5,
  uiTextDim: 0xa59f8e,
  uiAccent: 0xc9a85c,
  uiDanger: 0xb8574a,
  uiStick: 0xeee8d5,
  fog: 0x16181a,
  mapPlayer: 0xe8d26a,
} as const;

export type PaletteKey = keyof typeof PALETTE;

/** Цвет палитры в CSS-формате #rrggbb. */
export function css(key: PaletteKey): string {
  return '#' + PALETTE[key].toString(16).padStart(6, '0');
}
