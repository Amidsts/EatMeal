import { darkTheme, lightTheme } from "@/components/ui/theme/colours";
import { Stack } from "expo-router";
import { useState } from "react";
// import { ThemeProvider } from "@/components/ui/store/ThemeContext";
import { ThemeProvider } from "styled-components/native";


export default function RootLayout() {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const theme = isDarkMode ? darkTheme : lightTheme;

  return (
    <ThemeProvider theme={theme}>
      <Stack />
    </ThemeProvider>
  );
}
