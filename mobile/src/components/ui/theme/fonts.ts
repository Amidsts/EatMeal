import { IS_IOS } from "@/utils/platform";
import { moderateScale } from "react-native-size-matters";
import { TextStyle } from "react-native";

const iosFonts = {
  primary: "Graphik-Regular",
  primaryMedium: "Graphik-Medium",
  primarySemiBold: "Graphik-Semibold",
  primaryBold: "Graphik-Bold",
};

const androidFonts = {
  primary: "graphik_regular",
  primaryMedium: "graphik_medium",
  primarySemiBold: "graphik_semibold",
  primaryBold: "graphik_bold",
};

function normalize(number: number, factor = 0.25) {
  return moderateScale(number, factor);
}

const fonts = IS_IOS ? iosFonts : androidFonts;

const spacing = {
  s0: `${normalize(0)}px`,
  s1: `${normalize(1)}px`,
  s2: `${normalize(2)}px`,
  s4: `${normalize(4)}px`,
  s8: `${normalize(8)}px`,
  s12: `${normalize(12)}px`,
  s14: `${normalize(14)}px`,
  s16: `${normalize(16)}px`,
  s20: `${normalize(20)}px`,
  s24: `${normalize(24)}px`,
  s32: `${normalize(32)}px`,
  s40: `${normalize(40)}px`,
  s48: `${normalize(48)}px`,
  s56: `${normalize(56)}px`,
  s64: `${normalize(64)}px`,
  s72: `${normalize(72)}px`,
  s80: `${normalize(80)}px`,
};

const typography: Record<string, TextStyle> = {
  h1: {
    fontSize: normalize(36),
    // fontFamily: fonts.primaryBold,
    lineHeight: normalize(41.4),
    padding: normalize(24),
    fontWeight: 700
  },

  h2: {
    fontSize: normalize(28),
    // fontFamily: fonts.primaryBold,
    lineHeight: normalize(35),
    padding: normalize(16),
    fontWeight: 700
  },

  h2SemiBold: {
    fontSize: normalize(24),
    // fontFamily: fonts.primarySemiBold,
    lineHeight: normalize(30),
    padding: normalize(8),
    fontWeight: 600
  },

  h3: {
    fontSize: normalize(20),
    // fontFamily: fonts.primaryBold,
    lineHeight: normalize(25),
    padding: normalize(8),
    fontWeight: 700
  },

  h3SemiBold: {
    fontSize: normalize(20),
    // fontFamily: fonts.primarySemiBold,
    lineHeight: normalize(25),
    padding: normalize(8),
    fontWeight: 600
  },

  h4: {
    fontSize: normalize(17),
    // fontFamily: fonts.primaryBold,
    lineHeight: normalize(21.25),
    padding: normalize(8),
    fontWeight: 700
  },

  h4SemiBold: {
    fontSize: normalize(17),
    // fontFamily: fonts.primarySemiBold,
    lineHeight: normalize(21.25),
    padding: normalize(8),
    fontWeight: 600
  },

  bodyDefault: {
    fontSize: normalize(17),
    // fontFamily: fonts.primary,
    lineHeight: normalize(20),
    padding: normalize(16),
    fontWeight: "normal"
  },

  bodyDefaultSemiBold: {
    fontSize: normalize(17),
    // fontFamily: fonts.primarySemiBold,
    lineHeight: normalize(24.65),
    padding: normalize(16),
    fontWeight: 600
  },

  bodySmall: {
    fontSize: normalize(15),
    // fontFamily: fonts.primary,
    lineHeight: normalize(21.75),
    padding: normalize(16),
    fontWeight: "normal"
  },

  bodySmallSemiBold: {
    fontSize: normalize(15),
    // fontFamily: fonts.primarySemiBold,
    lineHeight: normalize(21.75),
    padding: normalize(16),
    fontWeight: 600
  },

  listDefault: {
    fontSize: normalize(15),
    // fontFamily: fonts.primary,
    lineHeight: normalize(18),
    padding: 0,
    fontWeight: "normal"
  },

  textDefault: {
    fontSize: normalize(13),
    // fontFamily: fonts.primary,
    lineHeight: normalize(15),
    padding: 0,
    fontWeight: "normal"
  },

  textBold: {
    fontSize: normalize(13),
    // fontFamily: fonts.primarySemiBold,
    lineHeight: normalize(15),
    padding: 0,
    fontWeight: 600
  },

  listMedium: {
    fontSize: normalize(15),
    // fontFamily: fonts.primaryMedium,
    lineHeight: normalize(18),
    padding: 0,
    fontWeight: 500,
  },

  listSubTitle: {
    fontSize: normalize(13),
    // fontFamily: fonts.primary,
    lineHeight: normalize(17.55),
    padding: 0,
    fontWeight: 400,
  },

  listSubTitleMedium: {
    fontSize: normalize(13),
    // fontFamily: fonts.primaryMedium,
    lineHeight: normalize(17.55),
    padding: 0,
    fontWeight: 500,
  },

  label: {
    fontSize: normalize(13),
    // fontFamily: fonts.primaryMedium,
    lineHeight: normalize(14),
    padding: 0,
    fontWeight: 500,
  },

  hint: {
    fontSize: normalize(12),
    // fontFamily: fonts.primary,
    lineHeight: normalize(15),
    padding: normalize(8),
    fontWeight: 400,
  },

  buttonDefault: {
    fontSize: normalize(16),
    // fontFamily: fonts.primarySemiBold,
    lineHeight: normalize(18),
    padding: 0,
    fontWeight: 600,
  },

  buttonSmall: {
    fontSize: normalize(15),
    // fontFamily: fonts.primarySemiBold,
    lineHeight: normalize(16),
    padding: 0,
    fontWeight: 600,
  },

  buttonTiny: {
    fontSize: normalize(14),
    // fontFamily: fonts.primarySemiBold,
    lineHeight: normalize(15),
    padding: 0,
    fontWeight: 600,
  },
};

export { fonts, spacing, typography, normalize };