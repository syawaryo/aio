"use client";
import { createTheme, MantineProvider, Button, Paper, TextInput, Textarea, Select, Badge } from '@mantine/core';
import type { ReactNode } from 'react';
const theme = createTheme({
  fontFamily: 'Inter, "Noto Sans JP", sans-serif',
  headings: { fontFamily: 'Inter, "Noto Sans JP", sans-serif', fontWeight: '600' },
  primaryColor: 'ocean', primaryShade: 7, defaultRadius: 'md',
  colors: { ocean: ['#edf7f5','#d9ece8','#b4d8d1','#8bc2b8','#65ada0','#469789','#2c8074','#176b63','#12584f','#104940'] },
  fontSizes: { xs: '0.75rem', sm: '0.8125rem', md: '0.875rem', lg: '1rem', xl: '1.125rem' },
  components: {
    Button: Button.extend({ defaultProps: { size: 'sm', fw: 500 } }),
    Paper: Paper.extend({ defaultProps: { withBorder: true, radius: 'md' } }),
    TextInput: TextInput.extend({ defaultProps: { size: 'sm' } }),
    Textarea: Textarea.extend({ defaultProps: { size: 'sm' } }),
    Select: Select.extend({ defaultProps: { size: 'sm' } }),
    Badge: Badge.extend({ defaultProps: { variant: 'light', radius: 'sm', fw: 500, tt: 'none' } }),
  },
});
export function DesignProvider({ children }: { children: ReactNode }) {
  return <MantineProvider theme={theme} forceColorScheme="light">{children}</MantineProvider>;
}
