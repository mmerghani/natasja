import { createTheme } from '@mui/material/styles';

export const colors = {
  bg: '#0b0b0b',
  bgSoft: '#131210',
  card: '#171512',
  cardHover: '#1d1a16',
  cream: '#f3ead8',
  muted: '#b9ad97',
  faint: '#8d8270',
  gold: '#f2b33d',
  red: '#e23a2e',
  green: '#2aa363',
  line: 'rgba(243, 234, 216, 0.12)',
  lineStrong: 'rgba(243, 234, 216, 0.24)',
  ink: '#0b0b0b',
};

const display = '"Anton", "Arial Narrow", Impact, sans-serif';
const body = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const theme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: colors.gold, light: '#ffd27a', dark: '#c98d1f', contrastText: colors.ink },
    secondary: { main: colors.cream, contrastText: colors.ink },
    error: { main: colors.red, contrastText: '#fff' },
    warning: { main: colors.gold, contrastText: colors.ink },
    success: { main: colors.green, contrastText: '#fff' },
    info: { main: '#7aa7ff' },
    background: { default: colors.bg, paper: colors.card },
    text: { primary: colors.cream, secondary: colors.muted, disabled: '#776d5d' },
    divider: colors.line,
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: body,
    fontSize: 14,
    h1: { fontFamily: display, fontWeight: 400, letterSpacing: '0.01em', textTransform: 'uppercase', lineHeight: 1 },
    h2: { fontFamily: display, fontWeight: 400, letterSpacing: '0.01em', textTransform: 'uppercase', lineHeight: 1.04 },
    h3: { fontFamily: display, fontWeight: 400, letterSpacing: '0.01em', textTransform: 'uppercase', lineHeight: 1.08 },
    h4: { fontFamily: display, fontWeight: 400, letterSpacing: '0.01em', textTransform: 'uppercase', lineHeight: 1.1 },
    h5: { fontFamily: display, fontWeight: 400, letterSpacing: '0.01em', textTransform: 'uppercase', lineHeight: 1.15 },
    h6: { fontFamily: display, fontWeight: 400, letterSpacing: '0.02em', textTransform: 'uppercase', lineHeight: 1.2 },
    subtitle1: { fontWeight: 600 },
    subtitle2: { fontWeight: 600, letterSpacing: '0.02em' },
    button: { fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', fontSize: '0.78rem' },
    overline: { fontWeight: 700, letterSpacing: '0.18em', fontSize: '0.68rem' },
    caption: { fontSize: '0.76rem' },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { backgroundColor: colors.bg, color: colors.cream, colorScheme: 'dark' },
        '*::selection': { backgroundColor: 'rgba(242,179,61,0.3)' },
        'input[type="date"]::-webkit-calendar-picker-indicator': { filter: 'invert(0.85)' },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none' },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 999, paddingInline: 18, paddingBlock: 8, textTransform: 'uppercase' },
        sizeSmall: { paddingInline: 12, paddingBlock: 5, fontSize: '0.7rem' },
        containedPrimary: {
          '&:hover': { backgroundColor: '#ffc552' },
        },
        outlined: { borderColor: colors.lineStrong },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: { borderRadius: 10 },
      },
    },
    MuiTextField: {
      defaultProps: { size: 'small', variant: 'outlined' },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: 'rgba(11, 11, 11, 0.55)',
          borderRadius: 8,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: colors.lineStrong },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(243,234,216,0.45)' },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: colors.gold, borderWidth: 1 },
          '&.Mui-disabled': { backgroundColor: 'rgba(11,11,11,0.3)' },
        },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: { color: colors.muted, '&.Mui-focused': { color: colors.gold } },
      },
    },
    MuiFormHelperText: {
      styleOverrides: { root: { marginLeft: 2, fontSize: '0.74rem' } },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderBottom: `1px solid ${colors.line}`, padding: '14px 14px' },
        head: {
          color: colors.muted,
          fontSize: '0.68rem',
          fontWeight: 700,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
          backgroundColor: 'rgba(11,11,11,0.35)',
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: { '&:last-child td': { borderBottom: 0 } },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 700, borderRadius: 999, letterSpacing: '0.02em' },
        sizeSmall: { height: 24, fontSize: '0.7rem' },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'uppercase',
          fontWeight: 700,
          letterSpacing: '0.1em',
          fontSize: '0.76rem',
          minHeight: 46,
        },
      },
    },
    MuiTabs: {
      styleOverrides: { indicator: { backgroundColor: colors.gold, height: 3 } },
    },
    MuiDialog: {
      styleOverrides: {
        paper: { backgroundColor: '#141310', border: `1px solid ${colors.lineStrong}`, backgroundImage: 'none' },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: { backgroundColor: '#1b1814', border: `1px solid ${colors.lineStrong}`, backgroundImage: 'none' },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: { backgroundColor: '#2a251d', color: colors.cream, border: `1px solid ${colors.line}`, fontSize: '0.75rem' },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: 8 },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        switchBase: { color: '#7c715f' },
        track: { backgroundColor: 'rgba(243,234,216,0.2)' },
      },
    },
    MuiSkeleton: {
      styleOverrides: {
        root: { backgroundColor: 'rgba(243, 234, 216, 0.08)' },
      },
    },
    RaSidebar: {
      styleOverrides: {
        root: {
          '& .RaSidebar-fixed': {
            backgroundColor: '#0f0e0c',
            borderRight: `1px solid ${colors.line}`,
          },
          '& .RaSidebar-paper': { backgroundColor: '#0f0e0c' },
        },
      },
    },
    RaMenuItemLink: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          margin: '2px 10px',
          minHeight: 42,
          color: colors.muted,
          fontSize: '0.82rem',
          fontWeight: 600,
          letterSpacing: '0.04em',
          '& .MuiListItemIcon-root': { color: 'inherit', minWidth: 36 },
          '&:hover': { backgroundColor: 'rgba(243,234,216,0.06)', color: colors.cream },
          '&.RaMenuItemLink-active': {
            backgroundColor: 'rgba(242,179,61,0.12)',
            color: colors.gold,
            '& .MuiListItemIcon-root': { color: colors.gold },
          },
        },
      },
    },
    RaLayout: {
      styleOverrides: {
        root: {
          '& .RaLayout-content': { backgroundColor: colors.bg, padding: 0 },
          '& .RaLayout-contentWithSidebar': { backgroundColor: colors.bg },
        },
      },
    },
  },
});

export default theme;
