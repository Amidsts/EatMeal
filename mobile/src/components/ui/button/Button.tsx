import { FunctionComponent } from "react";
import {
  StyleProp,
  ViewStyle,
  Text,
  ActivityIndicator,
  TextStyle,
} from "react-native";
import styled, { useTheme } from "styled-components/native";
import { normalize } from "../theme";

type ButtonSize = "small" | "medium" | "large";
export type ButtonProps = {
  title: string;
  onPress: () => void;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  activeOpacity?: number;
  appearance: appearanceProp;
  textStyle?: StyleProp<TextStyle>;
};

// type appearanceProp =
//   | "primary"
//   | "secondary"
//   | "text"
//   | "danger"
//   | "success"
//   | "secondary-danger"
//   | "secondary-success"
//   | "text-danger";
type appearanceProp = "primary" | "secondary";

type appearanceType = {
  disabled?: string;
  main?: string;
  textColor?: string;
  disabledTextColor?: string;
};

type appearanceOptions = Record<appearanceProp, appearanceType>;

type ButtonSizeOptions = {
  borderRadius: number;
  // textType: string;
};

type ButtonSizeStyles = Record<ButtonSize, ButtonSizeOptions>;
export type ButtonComponentProps = {
  appearance: appearanceType;
  disabled?: boolean;
  size: {
    borderRadius: number;
    // textType: string;
  };
};

const sizeStyle: ButtonSizeStyles = {
  small: {
    borderRadius: normalize(8),
  },
  medium: {
    borderRadius: normalize(12),
  },
  large: {
    borderRadius: normalize(16),
  },
};

export const Button: FunctionComponent<ButtonProps> = ({
  title,
  onPress,
  disabled,
  loading,
  style,
  activeOpacity,
  appearance,
  size = "medium",
  textStyle,
}) => {
  const theme = useTheme();

  const appearanceStyles: appearanceOptions = {
    primary: {
      disabled: theme.colors.brandPrimary20,
      main: theme.colors.brandPrimary100,
      textColor: theme.colors.brandPrimary100,
      disabledTextColor: theme.colors.brandPrimary20,
    },
    secondary: {
      disabled: theme.colors.brandSecondary20,
      main: theme.colors.brandSecondary100,
      textColor: theme.colors.brandSecondary100,
      disabledTextColor: theme.colors.brandSecondary20,
    },
  };
  
  const textColor = disabled
    ? appearanceStyles[appearance].disabledTextColor
    : appearanceStyles[appearance].textColor;

  return (
    <ButtonComponent
      onPress={onPress}
      disabled={disabled || loading}
      appearance={appearanceStyles[appearance]}
      size={sizeStyle[size]}
      style={style}
      activeOpacity={activeOpacity || 0.7}
    >
      {loading ? (
        <ActivityIndicator color={appearanceStyles[appearance].main} />
      ) : (
        <Text style={{ ...textStyle, color: textColor }}>{title}</Text>
      )}
    </ButtonComponent>
  );
};

const ButtonComponent = styled.TouchableOpacity<ButtonComponentProps>`
  padding-vertical: ${({ theme }) => theme.spacing.s14}px;
  padding-horizontal: ${({ theme }) => theme.spacing.s24}px;
  border-radius: ${({ size }) => size.borderRadius}px;
  align-items: center;
  justify-content: center;
  flex-direction: row;
  background-color: ${({ appearance, disabled }) =>
    disabled ? appearance.disabled : appearance.main};
`;
