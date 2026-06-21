import { normalize, spacing, typography } from "./fonts";

export const lightColors = {
  //Brand
  brandPrimary100: "#004CFF",
  brandPrimary60: "#004CFF99",
  brandPrimary20: "#004CFF33",
  brandSecondary100: "#EC4E4E",
  brandSecondary60: "#EC4E4E99",
  brandSecondary20: "#EC4E4E33",
  brandTertiary100: "#FFB703",
  brandTertiary60: "#FFB70399",
  brandTertiary20: "#FFB70333",

  //Text
    textPrimary: "#090B0E",
    textPrimaryDisabled: "#090B0E66",
    textSecondary: "#6D7878",
  //   textDanger: "#EA1A16",
  //   textDangerDisabled: "#EA1A1666",
  //   textYellow: "#FFC000",
  //   textGreen: "#07AC35",
  //   textGreenDisabled: "#07AC3566",

  // Background
  //   bgBase: "#FFFFFF",
  //   bgLayerOne: "#F7F6F7",
  //   bgDanger: "#EA1A16",
  //   bgDangerDisabled: "#EA1A1666",
  //   bgWarn: "#FFC000",
  //   bgSuccess: "#07AC35",

  //Container

  //misceleneous
  //   border: "#E0E0E0",
  //   divider: "#E0E0E0",
};

export const darkColors = {
  //Brand
  brandPrimary100: "#007BFF",
  brandPrimary60: "#007BFF99",
  brandPrimary20: "#007BFF33",
  brandSecondary100: "#2EC4B6",
  brandSecondary60: "#2EC4B699",
  brandSecondary20: "#2EC4B633",
  brandTertiary100: "#FFB703",
  brandTertiary60: "#FFB70399",
  brandTertiary20: "#FFB70333",

    //Text
    textPrimary: "#FFFFFF",
    textPrimaryDisabled: "#FFFFFF66",
    textSecondary: "#A0A0A0",
  //   textDanger: "#EA1A16",
  //   textDangerDisabled: "#EA1A1666",
  //   textYellow: "#FFC000",
  //   textGreen: "#07AC35",
  //   textGreenDisabled: "#07AC3566",
};

export const lightTheme = {
  colors: lightColors,
  spacing,
  typography,
  normalize
};

export const darkTheme = {
  colors: darkColors,
  spacing,
  typography,
  normalize
};