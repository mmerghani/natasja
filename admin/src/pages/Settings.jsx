import { useCallback, useEffect, useMemo, useState } from 'react';
import { Title } from 'react-admin';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  InputAdornment,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import { ErrorBlock, LoadingBlock, PageHeader, Panel, Pill, Toast } from '../components/ui.jsx';
import { getSettings, saveSettings } from '../api.js';
import { useAdminMe } from '../me.jsx';
import { colors } from '../theme.js';
import { dkkToOre, formatMoney, oreToDkkInput, validEmail } from '../format.js';

function toForm(data) {
  return {
    shippingDkk: oreToDkkInput(data.shippingFlatOre),
    thresholdDkk: oreToDkkInput(data.freeShippingThresholdOre),
    lowStockThreshold: String(data.lowStockThreshold ?? 3),
    maxQtyPerItem: String(data.maxQtyPerItem ?? 10),
    notifyEmail: data.notifyEmail || '',
    shopOpen: Boolean(data.shopOpen),
  };
}

function validate(form) {
  const errors = {};
  const shippingOre = dkkToOre(form.shippingDkk);
  const thresholdOre = dkkToOre(form.thresholdDkk);
  if (shippingOre === null || shippingOre < 0) errors.shippingDkk = 'Enter a valid amount, for example 49.';
  if (thresholdOre === null || thresholdOre < 0) errors.thresholdDkk = 'Enter a valid amount, for example 600.';
  if (shippingOre !== null && thresholdOre !== null && thresholdOre < shippingOre) {
    errors.thresholdDkk = 'The free-shipping threshold must be at least the shipping fee.';
  }

  const lowStock = Number(form.lowStockThreshold);
  if (!/^\d+$/.test(String(form.lowStockThreshold).trim()) || !Number.isInteger(lowStock) || lowStock < 0 || lowStock > 100000) {
    errors.lowStockThreshold = 'Use a whole number from 0 to 100000.';
  }

  const maxQty = Number(form.maxQtyPerItem);
  if (!/^\d+$/.test(String(form.maxQtyPerItem).trim()) || !Number.isInteger(maxQty) || maxQty < 1 || maxQty > 100) {
    errors.maxQtyPerItem = 'Use a whole number from 1 to 100.';
  }

  if (!validEmail(form.notifyEmail)) errors.notifyEmail = 'Enter a valid email address.';

  return {
    errors,
    values: {
      shippingFlatOre: shippingOre,
      freeShippingThresholdOre: thresholdOre,
      lowStockThreshold: lowStock,
      maxQtyPerItem: maxQty,
      notifyEmail: form.notifyEmail.trim(),
      shopOpen: Boolean(form.shopOpen),
    },
  };
}

function StatusRow({ label, children }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, py: 1, borderBottom: `1px solid ${colors.line}`, '&:last-of-type': { borderBottom: 0 } }}>
      <Typography sx={{ fontSize: '0.84rem', color: colors.muted }}>{label}</Typography>
      <Box sx={{ textAlign: 'right' }}>{children}</Box>
    </Box>
  );
}

export default function Settings() {
  const { refreshMe } = useAdminMe();
  const [data, setData] = useState(null);
  const [savedForm, setSavedForm] = useState(null);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [toast, setToast] = useState(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    getSettings()
      .then((res) => {
        if (!alive) return;
        const next = toForm(res);
        setData(res);
        setSavedForm(next);
        setForm(next);
        setErrors({});
        setSaveError('');
      })
      .catch((e) => {
        if (alive) setLoadError(e.message || 'Could not load settings.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [tick]);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(savedForm), [form, savedForm]);

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setSaveError('');
  }

  async function handleSave(event) {
    event?.preventDefault?.();
    if (!form || saving) return;
    const { errors: found, values } = validate(form);
    setErrors(found);
    if (Object.keys(found).length) {
      setToast({ severity: 'error', message: 'Check the highlighted fields before saving.' });
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const res = await saveSettings(values);
      const next = toForm(res);
      setData(res);
      setSavedForm(next);
      setForm(next);
      setErrors({});
      setToast({ severity: 'success', message: 'Settings saved.' });
      await refreshMe();
    } catch (e) {
      setSaveError(e.message || 'Could not save settings.');
      setToast({ severity: 'error', message: e.message || 'Could not save settings.' });
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    setForm(savedForm);
    setErrors({});
    setSaveError('');
  }

  const preview = useMemo(() => {
    if (!form) return null;
    const fee = dkkToOre(form.shippingDkk);
    const threshold = dkkToOre(form.thresholdDkk);
    if (fee === null || threshold === null || threshold < fee) return null;
    return { fee, threshold };
  }, [form]);

  const mode = data?.mode || 'unconfigured';
  const test = mode === 'test';
  const unconfigured = mode === 'unconfigured';
  const stripeLabel = mode === 'live' ? 'Live' : unconfigured ? 'Not configured' : 'Test mode';

  return (
    <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1280, mx: 'auto' }}>
      <Title title="Settings" />
      <PageHeader
        eyebrow="Shop configuration"
        title="Settings"
        subtitle="Shipping, stock limits, order alerts and the shop pause switch. Changes apply to new checkouts immediately."
        actions={
          <>
            <Button variant="outlined" color="secondary" startIcon={<RefreshRoundedIcon />} onClick={reload} disabled={loading || saving}>
              Reload
            </Button>
            <Button variant="outlined" color="secondary" onClick={handleReset} disabled={!dirty || saving}>
              Discard
            </Button>
            <Button
              variant="contained"
              startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveRoundedIcon />}
              onClick={handleSave}
              disabled={!form || saving || !dirty}
            >
              {saving ? 'Saving…' : 'Save changes'}
            </Button>
          </>
        }
      />

      {loading && !form ? <LoadingBlock label="Loading settings…" /> : null}
      {loadError && !form ? <ErrorBlock message={loadError} onRetry={reload} /> : null}

      {form ? (
        <Box component="form" onSubmit={handleSave} noValidate sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.55fr 1fr' }, gap: 2.5, alignItems: 'start' }}>
          <Box sx={{ display: 'grid', gap: 2.5 }}>
            {saveError ? <Alert severity="error">{saveError}</Alert> : null}

            <Panel>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, mb: 0.5 }}>
                <LocalShippingRoundedIcon sx={{ color: colors.gold, fontSize: 20 }} />
                <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem' }}>
                  Shipping
                </Typography>
              </Box>
              <Typography sx={{ color: colors.muted, fontSize: '0.84rem', mb: 2 }}>
                One flat fee per order. We ship to the EU, the UK, Norway and Iceland. Prices include VAT.
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                <TextField
                  label="Flat shipping fee"
                  value={form.shippingDkk}
                  onChange={(e) => setField('shippingDkk', e.target.value)}
                  error={Boolean(errors.shippingDkk)}
                  helperText={errors.shippingDkk || 'Charged on orders below the free-shipping threshold.'}
                  disabled={saving}
                  slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { endAdornment: <InputAdornment position="end">kr</InputAdornment> } }}
                  fullWidth
                />
                <TextField
                  label="Free shipping from"
                  value={form.thresholdDkk}
                  onChange={(e) => setField('thresholdDkk', e.target.value)}
                  error={Boolean(errors.thresholdDkk)}
                  helperText={errors.thresholdDkk || 'Free when the item subtotal reaches this amount.'}
                  disabled={saving}
                  slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { endAdornment: <InputAdornment position="end">kr</InputAdornment> } }}
                  fullWidth
                />
              </Box>
            </Panel>

            <Panel>
              <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem', mb: 0.5 }}>
                Stock &amp; limits
              </Typography>
              <Typography sx={{ color: colors.muted, fontSize: '0.84rem', mb: 2 }}>
                Low stock shows as “Only X left” in the shop and on the dashboard. The quantity limit applies to each size or product in one order.
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                <TextField
                  label="Low-stock threshold"
                  value={form.lowStockThreshold}
                  onChange={(e) => setField('lowStockThreshold', e.target.value.replace(/[^\d]/g, ''))}
                  error={Boolean(errors.lowStockThreshold)}
                  helperText={errors.lowStockThreshold || 'Items at or below this count are flagged.'}
                  disabled={saving}
                  slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                  fullWidth
                />
                <TextField
                  label="Max quantity per item"
                  value={form.maxQtyPerItem}
                  onChange={(e) => setField('maxQtyPerItem', e.target.value.replace(/[^\d]/g, ''))}
                  error={Boolean(errors.maxQtyPerItem)}
                  helperText={errors.maxQtyPerItem || 'Most units a customer can buy of one size or product.'}
                  disabled={saving}
                  slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                  fullWidth
                />
              </Box>
            </Panel>

            <Panel>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, mb: 0.5 }}>
                <NotificationsActiveRoundedIcon sx={{ color: colors.gold, fontSize: 20 }} />
                <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem' }}>
                  Order alerts
                </Typography>
              </Box>
              <Typography sx={{ color: colors.muted, fontSize: '0.84rem', mb: 2 }}>
                We send one short email here for each paid order, and a warning if a late payment needs your help. Customers get their receipt from Stripe.
              </Typography>
              <TextField
                label="Alert email"
                type="email"
                value={form.notifyEmail}
                onChange={(e) => setField('notifyEmail', e.target.value)}
                error={Boolean(errors.notifyEmail)}
                helperText={errors.notifyEmail || 'Use an inbox you check often.'}
                disabled={saving}
                fullWidth
                autoComplete="email"
              />
            </Panel>

            <Panel>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, flex: 1, minWidth: 240 }}>
                  <StorefrontRoundedIcon sx={{ color: form.shopOpen ? colors.green : colors.gold, fontSize: 22, mt: 0.3 }} />
                  <Box>
                    <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem' }}>
                      Shop status
                    </Typography>
                    <Typography sx={{ color: colors.muted, fontSize: '0.84rem', mt: 0.4 }}>
                      {form.shopOpen
                        ? 'Open. Customers can start checkout and pay by card.'
                        : 'Paused. Customers can browse, but new checkouts are blocked until you open the shop again.'}
                    </Typography>
                  </Box>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <Pill label={form.shopOpen ? 'Open' : 'Paused'} tone={form.shopOpen ? 'green' : 'gold'} />
                  <Switch
                    checked={form.shopOpen}
                    onChange={(e) => setField('shopOpen', e.target.checked)}
                    disabled={saving}
                    color="success"
                    inputProps={{ 'aria-label': 'Shop open' }}
                  />
                </Box>
              </Box>
            </Panel>

            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1.5, pb: 2 }}>
              <Button variant="outlined" color="secondary" onClick={handleReset} disabled={!dirty || saving}>
                Discard changes
              </Button>
              <Button
                type="submit"
                variant="contained"
                startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveRoundedIcon />}
                disabled={saving || !dirty}
              >
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
            </Box>
          </Box>

          <Box sx={{ display: 'grid', gap: 2.5 }}>
            <Panel>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: colors.gold, mb: 0.4 }}>
                Live preview
              </Typography>
              <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem', mb: 1.5 }}>
                Shipping at checkout
              </Typography>
              {preview ? (
                <Box sx={{ display: 'grid', gap: 1 }}>
                  <Box sx={{ p: 1.5, borderRadius: '10px', border: `1px solid ${colors.line}`, backgroundColor: 'rgba(11,11,11,0.35)' }}>
                    <Typography sx={{ fontSize: '0.74rem', color: colors.muted, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 700 }}>
                      Standard shipping
                    </Typography>
                    <Typography sx={{ fontSize: '0.9rem', mt: 0.5 }}>
                      {preview.fee === 0 ? 'Free on every order' : `${formatMoney(preview.fee)} on orders under ${formatMoney(preview.threshold)}`}
                    </Typography>
                  </Box>
                  <Box sx={{ p: 1.5, borderRadius: '10px', border: '1px solid rgba(42,163,99,0.35)', backgroundColor: 'rgba(42,163,99,0.07)' }}>
                    <Typography sx={{ fontSize: '0.74rem', color: '#6fe0a0', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 700 }}>
                      Free shipping
                    </Typography>
                    <Typography sx={{ fontSize: '0.9rem', mt: 0.5 }}>
                      When the item subtotal is {formatMoney(preview.threshold)} or more
                    </Typography>
                  </Box>
                </Box>
              ) : (
                <Typography sx={{ color: colors.muted, fontSize: '0.84rem' }}>Enter valid shipping amounts to see the preview.</Typography>
              )}
            </Panel>

            <Panel>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: colors.gold, mb: 0.4 }}>
                Read only
              </Typography>
              <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem', mb: 1 }}>
                Connections
              </Typography>
              <StatusRow label="Stripe payments">
                <Pill label={stripeLabel} tone={mode === 'live' ? 'green' : 'red'} icon={<CreditCardRoundedIcon />} />
              </StatusRow>
              <StatusRow label="Order alert email (Resend)">
                <Pill label={data?.resendConfigured ? 'Configured' : 'Not configured'} tone={data?.resendConfigured ? 'green' : 'red'} />
              </StatusRow>
              <StatusRow label="Bot check on checkout (Turnstile)">
                <Pill label={data?.turnstileConfigured ? 'Configured' : 'Off'} tone={data?.turnstileConfigured ? 'green' : 'gold'} icon={<ShieldRoundedIcon />} />
              </StatusRow>
              <StatusRow label="Currency">
                <Typography sx={{ fontSize: '0.86rem', fontWeight: 600 }}>
                  {data?.currency || 'DKK'} ({data?.currencyLabel || 'kr'})
                </Typography>
              </StatusRow>
              <Typography sx={{ color: colors.muted, fontSize: '0.78rem', mt: 1.5, lineHeight: 1.6 }}>
                {unconfigured
                  ? 'Stripe keys are not set yet. Checkout shows a setup message until STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are added in Cloudflare secrets.'
                  : test
                    ? 'Test mode uses Stripe sandbox keys. Test cards work and no real money moves. Live keys and webhooks are switched in Cloudflare secrets.'
                    : 'Live mode takes real card payments through Stripe. Refunds are made in the Stripe Dashboard and appear here by webhook.'}
              </Typography>
            </Panel>
          </Box>
        </Box>
      ) : null}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Box>
  );
}
