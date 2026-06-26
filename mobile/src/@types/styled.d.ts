import "styled-components/native";
import { lightColors } from "../components/ui/theme/colours";

declare module "styled-components/native" {
  export interface DefaultTheme {
    colors: typeof lightColors;

    spacing: {
      s0: string;
      s1: string;
      s2: string;
      s4: string;
      s8: string;
      s14: string;
      s12: string;
      s16: string;
      s20: string;
      s24: string;
      s32: string;
      s40: string;
      s48: string;
      s56: string;
      s64: string;
      s72: string;
      s80: string;
    };

    typography: {
      h1: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      h2: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      h2SemiBold: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      h3: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      h3SemiBold: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      h4: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      h4SemiBold: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      bodyDefault: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      bodyDefaultSemiBold: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      bodySmall: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      bodySmallSemiBold: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      listDefault: { fontSize: number; fontWeight: string; lineHeight: number; padding: number };
      listMedium: { fontSize: number; fontWeight: string; lineHeight: number; padding: number };
      listSubTitle: { fontSize: number; fontWeight: string; lineHeight: number; padding: number };
      listSubTitleMedium: { fontSize: number; fontWeight: string; lineHeight: number; padding: number };
      label: { fontSize: number; fontWeight: string; lineHeight: number; padding: number };
      hint: { fontSize: number; fontWeight: string; lineHeight: number; padding: string };
      buttonDefault: { fontSize: number; fontWeight: string; lineHeight: number; padding: number };
      buttonSmall: { fontSize: number; fontWeight: string; lineHeight: number; padding: number };
      buttonTiny: { fontSize: number; fontWeight: string; lineHeight: number; padding: number };
      textDefault: { fontSize: number; fontWeight: string; lineHeight: number; padding: number };
      textBold: { fontSize: number; fontWeight: string; lineHeight: number; padding: number };
    };
  }

  normalize: (size: number) => number;
}
