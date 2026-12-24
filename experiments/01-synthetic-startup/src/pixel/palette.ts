/**
 * Exact 16-bit pixel-art palette derived from docs/style-ref.jpg
 * Crisp dark pixel outlines + sunlit daylight concrete, warm oak, moss green, and cyan glass.
 */
export const PALETTE = {
  // Core 5 reference colors
  mossGreen: '#4E8A47',
  studioOak: '#D4A373',
  glassCyan: '#72E4E8',
  slateCharcoal: '#3C4654',
  concreteDaylight: '#E3E7EA',

  // Dark pixel outlines & shadows
  outline: '#1F252F',
  outlineSoft: '#2E3744',
  shadow: 'rgba(26, 33, 44, 0.28)',
  shadowStrong: 'rgba(20, 26, 36, 0.42)',

  // Oak wood ramp
  oakLight: '#E5BC8E',
  oakMid: '#D4A373',
  oakDark: '#B78352',
  oakDeep: '#8F6037',

  // Concrete daylight ramp
  concreteLight: '#EEF1F4',
  concreteMid: '#E3E7EA',
  concreteDark: '#CBD2D8',
  concreteLine: '#B8C1C9',

  // Moss & indoor foliage ramp
  mossBright: '#7EC45F',
  mossMid: '#4E8A47',
  mossDark: '#316130',
  mossDeep: '#1E4122',

  // Glass & window sky ramp
  glassFill: 'rgba(114, 228, 232, 0.24)',
  glassHighlight: 'rgba(218, 250, 252, 0.58)',
  glassEdge: '#72E4E8',
  skyTop: '#CFEFF7',
  skyBottom: '#EFF9FA',
  sunbeam: 'rgba(255, 247, 214, 0.22)',

  // Slate & metal ramp
  slateLight: '#687689',
  slateMid: '#3C4654',
  slateDark: '#272F3A',
  wallCream: '#EDEAE2',
  wallTrim: '#C9C4B8',

  // Accents (furniture, chairs, beanbags, DoorDash)
  coral: '#E86A58',
  coralDark: '#B84839',
  tealRug: '#3C8C87',
  tealRugLight: '#58ABA5',
  creamRug: '#DDD5C7',
  chairBlue: '#4A8FE2',
  chairGold: '#E8B84B',
  chairGreen: '#5AB06B',
  chairRed: '#DF5B5B',
  monitorGlow: '#4AC8E8',
  monitorDark: '#1E3148',
  doordashRed: '#E63946',
  doordashDark: '#A8202C',

  // Morale / status semantic colors
  moraleGood: '#10B981',
  moraleWarn: '#F59E0B',
  moraleBad: '#F43F5E',
  opticsPink: '#F472B6',
} as const;

export const SKIN_TONES = [
  '#F5CBA7',
  '#E8B490',
  '#D49A72',
  '#B67B56',
  '#8C583A',
  '#F9D8BC',
];

export const HAIR_COLORS = [
  '#232026',
  '#4A3222',
  '#7A4E2D',
  '#C9924A',
  '#2F3542',
  '#6B2D26',
  '#8A6240',
];

export const DEPT_SHIRT_COLORS: Record<string, string[]> = {
  Leadership: ['#2B3A4E', '#334E68', '#483D5B'],
  Engineering: ['#3B6EA5', '#2F855A', '#5B5EA6', '#3C4654', '#2C7A7B'],
  Product: ['#C05678', '#7C5295', '#D47B46', '#4A7C8C'],
  Sales: ['#2F8070', '#B85D43', '#3D6B99', '#8E5B3E'],
};
