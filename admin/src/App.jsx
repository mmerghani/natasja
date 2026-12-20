import { useCallback, useEffect, useMemo, useState } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { Admin, Resource } from 'react-admin';
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';
import theme, { colors } from './theme.js';
import { AdminSessionContext } from './me.jsx';
import { createDataProvider, getMe, logoutRequest, setUnauthorizedHandler } from './api.js';
import { ShopLayout } from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import ProductList from './pages/ProductList.jsx';
import ProductEdit from './pages/ProductEdit.jsx';
import OrderList from './pages/OrderList.jsx';
import OrderDetail from './pages/OrderDetail.jsx';
import Analytics from './pages/Analytics.jsx';
import SettingsPage from './pages/Settings.jsx';

function BootScreen({ error, onRetry }) {
  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        p: 3,
        background:
          'radial-gradient(700px 400px at 50% 0%, rgba(242,179,61,0.10), transparent 70%), #0b0b0b',
      }}
    >
      <Box sx={{ textAlign: 'center', maxWidth: 430, width: '100%' }}>
        <Box sx={{ height: 4, width: 84, mx: 'auto', mb: 2.5, borderRadius: 99, background: 'linear-gradient(90deg, #2aa363 0 33.33%, #f2b33d 33.33% 66.66%, #e23a2e 66.66% 100%)' }} />
        <Typography
          sx={{
            fontFamily: '"Anton", "Arial Narrow", Impact, sans-serif',
            fontSize: '2.2rem',
            textTransform: 'uppercase',
            letterSpacing: '0.03em',
            lineHeight: 1,
            color: colors.cream,
          }}
        >
          Natasja Saad
        </Typography>
        <Typography
          sx={{
            color: colors.muted,
            fontSize: '0.66rem',
            fontWeight: 700,
            letterSpacing: '0.2em',
            textTransform: 'uppercase',
            mt: 1,
            mb: 3.5,
          }}
        >
          Shop admin
        </Typography>
        {error ? (
          <>
            <Alert severity="error" sx={{ mb: 2, textAlign: 'left' }}>
              {error}
            </Alert>
            <Button variant="contained" onClick={onRetry}>
              Try again
            </Button>
          </>
        ) : (
          <CircularProgress size={28} sx={{ color: colors.gold }} />
        )}
      </Box>
    </Box>
  );
}

export default function App() {
  const [me, setMe] = useState(undefined);
  const [bootError, setBootError] = useState(null);

  const loadMe = useCallback(async () => {
    setBootError(null);
    try {
      const data = await getMe();
      setMe(data || null);
    } catch (e) {
      setBootError(e?.message || 'Could not load the admin. Check your connection and try again.');
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  useEffect(() => setUnauthorizedHandler(() => setMe(null)), []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } catch {
      /* the session is cleared locally even if the request fails */
    }
    setMe(null);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const data = await getMe();
      if (data) setMe(data);
    } catch {
      /* keep the current view; the next request will catch a lost session */
    }
  }, []);

  const dataProvider = useMemo(() => createDataProvider(), []);
  const session = useMemo(() => ({ me, logout, refreshMe }), [me, logout, refreshMe]);

  if (me === undefined) {
    return <BootScreen error={bootError} onRetry={loadMe} />;
  }

  if (me === null) {
    return <Login onAuthed={setMe} />;
  }

  return (
    <AdminSessionContext.Provider value={session}>
      <BrowserRouter basename="/admin">
        <Admin
          basename="/admin"
          title="Natasja Shop"
          dataProvider={dataProvider}
          theme={theme}
          layout={ShopLayout}
          dashboard={Dashboard}
          disableTelemetry
        >
          <Resource name="products" list={ProductList} create={ProductEdit} edit={ProductEdit} recordRepresentation="name" />
          <Resource name="orders" list={OrderList} show={OrderDetail} />
          <Resource name="analytics" list={Analytics} />
          <Resource name="settings" list={SettingsPage} />
        </Admin>
      </BrowserRouter>
    </AdminSessionContext.Provider>
  );
}
