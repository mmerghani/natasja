import { useState } from 'react';
import { AppBar as RAAppBar, Layout as RALayout, Menu as RAMenu, MenuItemLink, TitlePortal } from 'react-admin';
import {
  Box,
  CircularProgress,
  Divider,
  IconButton,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Tooltip,
  Typography,
} from '@mui/material';
import DashboardRoundedIcon from '@mui/icons-material/DashboardRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import InsightsRoundedIcon from '@mui/icons-material/InsightsRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import { useAdminMe } from '../me.jsx';
import { colors } from '../theme.js';

function ModeBadge({ mode }) {
  const test = mode !== 'live';
  const label = mode === 'live' ? 'Live' : mode === 'test' ? 'Test mode' : 'Stripe not set';
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.8,
        px: 1.1,
        py: 0.35,
        borderRadius: 999,
        border: '1px solid',
        borderColor: test ? 'rgba(226,58,46,0.5)' : 'rgba(42,163,99,0.5)',
        backgroundColor: test ? 'rgba(226,58,46,0.14)' : 'rgba(42,163,99,0.15)',
        color: test ? '#ff9d94' : '#6fe0a0',
        fontSize: '0.64rem',
        fontWeight: 800,
        letterSpacing: '0.1em',
        textTransform: 'uppercase',
        whiteSpace: 'nowrap',
      }}
    >
      <Box
        component="span"
        sx={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          backgroundColor: test ? '#ff6b5f' : '#4fd488',
          boxShadow: test ? '0 0 8px rgba(255,107,95,0.8)' : '0 0 8px rgba(79,212,136,0.8)',
        }}
      />
      {label}
    </Box>
  );
}

function AppBarTools() {
  const { me, logout } = useAdminMe();
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    try {
      await logout();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 1.5 }, ml: 'auto', pl: 1 }}>
      <ModeBadge mode={me?.mode} />
      <Typography
        sx={{
          display: { xs: 'none', md: 'block' },
          color: colors.muted,
          fontSize: '0.78rem',
          maxWidth: 200,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
        title={me?.email || ''}
      >
        {me?.email}
      </Typography>
      <Tooltip title="Sign out">
        <span>
          <IconButton
            onClick={handleLogout}
            disabled={busy}
            size="small"
            aria-label="Sign out"
            sx={{
              color: colors.muted,
              border: `1px solid ${colors.line}`,
              '&:hover': { color: colors.gold, borderColor: 'rgba(242,179,61,0.5)', backgroundColor: 'rgba(242,179,61,0.08)' },
            }}
          >
            {busy ? <CircularProgress size={16} color="inherit" /> : <LogoutRoundedIcon sx={{ fontSize: 19 }} />}
          </IconButton>
        </span>
      </Tooltip>
    </Box>
  );
}

function ShopAppBar() {
  return (
    <RAAppBar
      color="transparent"
      toolbar={<AppBarTools />}
      userMenu={false}
      sx={{
        backgroundColor: 'rgba(11, 11, 11, 0.92) !important',
        backdropFilter: 'blur(14px)',
        borderBottom: `1px solid ${colors.line}`,
        boxShadow: 'none',
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1 }}>
        <TitlePortal />
      </Box>
    </RAAppBar>
  );
}

const externalItemSx = {
  borderRadius: '8px',
  margin: '2px 10px',
  minHeight: 42,
  color: colors.muted,
  fontSize: '0.82rem',
  fontWeight: 600,
  letterSpacing: '0.04em',
  '& .MuiListItemIcon-root': { color: 'inherit', minWidth: 36 },
  '&:hover': { backgroundColor: 'rgba(243,234,216,0.06)', color: colors.gold },
};

function ShopMenu() {
  return (
    <RAMenu>
      <RAMenu.DashboardItem leftIcon={<DashboardRoundedIcon />} />
      <MenuItemLink to="/products" primaryText="Products" leftIcon={<Inventory2RoundedIcon />} />
      <MenuItemLink to="/orders" primaryText="Orders" leftIcon={<ReceiptLongRoundedIcon />} />
      <MenuItemLink to="/analytics" primaryText="Analytics" leftIcon={<InsightsRoundedIcon />} />
      <MenuItemLink to="/settings" primaryText="Settings" leftIcon={<SettingsRoundedIcon />} />
      <Divider sx={{ my: 1.25, mx: 2, borderColor: colors.line }} />
      <ListItemButton component="a" href="/shop" target="_blank" rel="noopener noreferrer" sx={externalItemSx}>
        <ListItemIcon>
          <StorefrontRoundedIcon />
        </ListItemIcon>
        <ListItemText
          primary="Open shop ↗"
          slotProps={{ primary: { fontSize: '0.82rem', fontWeight: 600, letterSpacing: '0.04em' } }}
        />
      </ListItemButton>
      <Box sx={{ px: 3, pt: 2, pb: 1 }}>
        <Typography sx={{ fontSize: '0.66rem', color: colors.faint, letterSpacing: '0.08em', lineHeight: 1.5 }}>
          NATASJA SAAD
          <br />
          OFFICIAL SHOP ADMIN
        </Typography>
      </Box>
    </RAMenu>
  );
}

export function ShopLayout(props) {
  return <RALayout {...props} appBar={ShopAppBar} menu={ShopMenu} appBarAlwaysOn />;
}
