import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Title } from 'react-admin';
import { Alert, Box, Button, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import InsightsRoundedIcon from '@mui/icons-material/InsightsRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  EmptyBlock,
  ErrorBlock,
  LoadingBlock,
  MetricRow,
  PageHeader,
  Panel,
  PaymentChip,
  Pill,
} from '../components/ui.jsx';
import { getAnalytics } from '../api.js';
import { colors } from '../theme.js';
import { formatDate, formatDay, formatMoney, formatNumber, orderRef } from '../format.js';

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'd7', label: 'Last 7 days' },
  { key: 'd30', label: 'Last 30 days' },
];

const quickLinks = [
  { label: 'Add a product', hint: 'Albums, shirts, caps, mugs…', to: '/products/create', icon: <AddRoundedIcon />, internal: true },
  { label: 'Open the shop', hint: 'See the storefront', href: '/shop', icon: <StorefrontRoundedIcon /> },
  { label: 'View analytics', hint: 'Sales and visits', to: '/analytics', icon: <InsightsRoundedIcon />, internal: true },
  { label: 'Shop settings', hint: 'Shipping, alerts, pause', to: '/settings', icon: <SettingsRoundedIcon />, internal: true },
];

const quickSx = {
  display: 'flex',
  alignItems: 'center',
  gap: 1.5,
  p: 1.5,
  borderRadius: '10px',
  border: `1px solid ${colors.line}`,
  backgroundColor: 'rgba(11,11,11,0.35)',
  textDecoration: 'none',
  color: colors.cream,
  transition: 'border-color 0.15s ease, background 0.15s ease, transform 0.15s ease',
  '&:hover': { borderColor: 'rgba(242,179,61,0.5)', backgroundColor: 'rgba(242,179,61,0.06)', transform: 'translateY(-1px)' },
  '& .ql-icon': {
    display: 'grid',
    placeItems: 'center',
    width: 36,
    height: 36,
    borderRadius: '9px',
    backgroundColor: 'rgba(242,179,61,0.12)',
    color: colors.gold,
    flexShrink: 0,
    '& svg': { fontSize: 19 },
  },
};

export default function Dashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const load = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    getAnalytics(30)
      .then((res) => {
        if (alive) setData(res);
      })
      .catch((e) => {
        if (alive) setError(e.message || 'Could not load the dashboard.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [tick]);

  const attention = data?.needsAttention || [];
  const recentOrders = data?.recentOrders || [];
  const lowStock = data?.lowStock || [];
  const series = data?.series || [];

  return (
    <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1440, mx: 'auto' }}>
      <Title title="Dashboard" />
      <PageHeader
        eyebrow="Overview"
        title="Dashboard"
        subtitle="The shop at a glance. Figures update from paid orders, stock holds and visits."
        actions={
          <>
            <Button component={Link} to="/orders" variant="outlined" color="secondary" startIcon={<ReceiptLongRoundedIcon />}>
              Orders
            </Button>
            <Button component={Link} to="/products/create" variant="contained" startIcon={<AddRoundedIcon />}>
              Add product
            </Button>
          </>
        }
      />

      {loading && !data ? <LoadingBlock label="Loading the dashboard…" minHeight={360} /> : null}
      {error && !data ? <ErrorBlock message={error} onRetry={load} /> : null}

      {data ? (
        <>
          {attention.length > 0 ? (
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 2,
                p: 2,
                mb: 3,
                borderRadius: '12px',
                border: '1px solid rgba(226,58,46,0.45)',
                background: 'linear-gradient(100deg, rgba(226,58,46,0.16), rgba(226,58,46,0.04))',
              }}
            >
              <WarningAmberRoundedIcon sx={{ color: '#ff8b80', fontSize: 28 }} />
              <Box sx={{ flex: 1, minWidth: 220 }}>
                <Typography sx={{ fontWeight: 700, color: '#ffd7d3' }}>
                  {attention.length === 1 ? '1 order needs attention' : `${attention.length} orders need attention`}
                </Typography>
                <Typography sx={{ color: colors.muted, fontSize: '0.86rem' }}>
                  A late payment could not reserve stock. Open the order and decide on a refund or manual fulfilment.
                </Typography>
              </Box>
              <Button component={Link} to="/orders?needsAttention=1" variant="contained" color="error" size="small">
                Review orders
              </Button>
            </Box>
          ) : null}

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 2, mb: 2.5 }}>
            {PERIODS.map(({ key, label }) => {
              const k = data.kpis?.[key] || { revenueOre: 0, paidOrders: 0, aovOre: 0, visits: 0 };
              return (
                <Panel key={key} sx={{ position: 'relative', overflow: 'hidden' }}>
                  <Box sx={{ position: 'absolute', inset: '0 0 auto 0', height: 3, background: key === 'today' ? colors.gold : key === 'd7' ? colors.red : colors.green, opacity: 0.85 }} />
                  <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: colors.muted, mb: 1 }}>
                    {label}
                  </Typography>
                  <Typography sx={{ fontFamily: '"Anton", Impact, sans-serif', fontSize: { xs: '1.9rem', sm: '2.2rem' }, lineHeight: 1.05, color: colors.cream, mb: 1.5 }}>
                    {formatMoney(k.revenueOre)}
                  </Typography>
                  <Box sx={{ borderTop: `1px solid ${colors.line}`, pt: 1 }}>
                    <MetricRow label="Paid orders" value={formatNumber(k.paidOrders)} />
                    <MetricRow label="Average order" value={formatMoney(k.aovOre)} />
                    <MetricRow label="Visits" value={formatNumber(k.visits)} />
                  </Box>
                </Panel>
              );
            })}
          </Box>

          <Panel sx={{ mb: 2.5 }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 1, mb: 1 }}>
              <Box>
                <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: colors.gold }}>
                  Revenue
                </Typography>
                <Typography sx={{ fontFamily: '"Anton", Impact, sans-serif', fontSize: '1.25rem', textTransform: 'uppercase', mt: 0.5 }}>
                  Last 30 days
                </Typography>
              </Box>
              <Typography sx={{ color: colors.muted, fontSize: '0.84rem' }}>
                {formatMoney(data.kpis?.d30?.revenueOre || 0)} · {formatNumber(data.kpis?.d30?.paidOrders || 0)} paid orders
              </Typography>
            </Box>
            <Box sx={{ height: 170, mx: -1 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f2b33d" stopOpacity={0.38} />
                      <stop offset="100%" stopColor="#f2b33d" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="day" tickFormatter={formatDay} tick={{ fill: '#8d8270', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={28} tickMargin={8} />
                  <YAxis hide domain={[0, 'auto']} />
                  <Tooltip
                    labelFormatter={formatDay}
                    formatter={(value) => [formatMoney(value), 'Revenue']}
                    contentStyle={{ backgroundColor: '#171512', border: '1px solid rgba(243,234,216,0.16)', borderRadius: 8, color: '#f3ead8', fontSize: '0.8rem' }}
                  />
                  <Area type="monotone" dataKey="revenueOre" stroke="#f2b33d" strokeWidth={2} fill="url(#dashRevenue)" dot={false} activeDot={{ r: 4, fill: '#f2b33d', stroke: '#0b0b0b' }} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </Box>
          </Panel>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.55fr 1fr' }, gap: 2.5, alignItems: 'start' }}>
            <Panel sx={{ p: 0, overflow: 'hidden' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, px: 2.5, pt: 2.2, pb: 1.8 }}>
                <Box>
                  <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: colors.gold }}>
                    Orders
                  </Typography>
                  <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.35rem', mt: 0.4 }}>
                    Recent orders
                  </Typography>
                </Box>
                <Button component={Link} to="/orders" size="small" color="primary" endIcon={<ArrowForwardRoundedIcon />}>
                  View all
                </Button>
              </Box>
              {recentOrders.length === 0 ? (
                <Box sx={{ px: 2.5, pb: 2.5 }}>
                  <EmptyBlock title="No orders yet" message="Paid orders from the shop appear here." icon={<ReceiptLongRoundedIcon />} />
                </Box>
              ) : (
                <Box className="ns-scroll">
                  <Table size="small" sx={{ minWidth: 560 }}>
                    <TableHead>
                      <TableRow>
                        <TableCell>Order</TableCell>
                        <TableCell>Customer</TableCell>
                        <TableCell>Date</TableCell>
                        <TableCell align="right">Total</TableCell>
                        <TableCell>Payment</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {recentOrders.map((o) => (
                        <TableRow key={o.id} hover className="ns-row-clickable" onClick={() => navigate(`/orders/${o.id}/show`)}>
                          <TableCell>
                            <Typography component="span" sx={{ fontWeight: 700, color: colors.gold, fontSize: '0.85rem' }}>
                              {orderRef(o)}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography sx={{ fontSize: '0.86rem', fontWeight: 600 }}>{o.name || '—'}</Typography>
                            <Typography sx={{ fontSize: '0.76rem', color: colors.muted }}>{o.email || '—'}</Typography>
                          </TableCell>
                          <TableCell sx={{ color: colors.muted, fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{formatDate(o.createdAt)}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: 'nowrap', fontSize: '0.86rem' }}>{formatMoney(o.totalOre)}</TableCell>
                          <TableCell>
                            <Box sx={{ display: 'flex', gap: 0.6, flexWrap: 'wrap' }}>
                              <PaymentChip status={o.paymentStatus} />
                              {o.needsAttention ? <Pill label="Attention" tone="red" /> : null}
                            </Box>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              )}
            </Panel>

            <Box sx={{ display: 'grid', gap: 2.5 }}>
              <Panel>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 1.5 }}>
                  <Box>
                    <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: colors.gold }}>
                      Inventory
                    </Typography>
                    <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.35rem', mt: 0.4 }}>
                      Low stock
                    </Typography>
                  </Box>
                  <Button component={Link} to="/products?stock=low" size="small" endIcon={<ArrowForwardRoundedIcon />}>
                    Products
                  </Button>
                </Box>
                {lowStock.length === 0 ? (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, color: colors.muted, py: 1.5 }}>
                    <CheckCircleRoundedIcon sx={{ color: colors.green }} />
                    <Typography sx={{ fontSize: '0.88rem' }}>Stock levels look healthy. Nothing is low right now.</Typography>
                  </Box>
                ) : (
                  <Box sx={{ display: 'grid', gap: 0.75 }}>
                    {lowStock.map((item) => (
                      <Box
                        key={`${item.productId}-${item.variantId}`}
                        component={Link}
                        to={`/products/${item.productId}`}
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1.5,
                          px: 1.4,
                          py: 1.05,
                          borderRadius: '9px',
                          border: `1px solid ${colors.line}`,
                          backgroundColor: 'rgba(11,11,11,0.3)',
                          textDecoration: 'none',
                          '&:hover': { borderColor: 'rgba(242,179,61,0.45)', backgroundColor: 'rgba(242,179,61,0.05)' },
                        }}
                      >
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontSize: '0.86rem', fontWeight: 600, color: colors.cream, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.productName}
                          </Typography>
                          <Typography sx={{ fontSize: '0.74rem', color: colors.muted }}>
                            {item.label ? `Size / option: ${item.label}` : 'Single version'}
                            {item.sku ? ` · ${item.sku}` : ''}
                          </Typography>
                        </Box>
                        <Pill label={item.stock <= 0 ? 'Sold out' : `${item.stock} left`} tone={item.stock <= 0 ? 'red' : 'gold'} />
                      </Box>
                    ))}
                  </Box>
                )}
              </Panel>

              <Panel>
                <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: colors.gold, mb: 0.4 }}>
                  Shortcuts
                </Typography>
                <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.35rem', mb: 1.5 }}>
                  Quick links
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.2 }}>
                  {quickLinks.map((q) =>
                    q.internal ? (
                      <Box key={q.label} component={Link} to={q.to} sx={quickSx}>
                        <span className="ql-icon">{q.icon}</span>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontSize: '0.86rem', fontWeight: 600 }}>{q.label}</Typography>
                          <Typography sx={{ fontSize: '0.74rem', color: colors.muted }}>{q.hint}</Typography>
                        </Box>
                      </Box>
                    ) : (
                      <Box key={q.label} component="a" href={q.href} target="_blank" rel="noopener noreferrer" sx={quickSx}>
                        <span className="ql-icon">{q.icon}</span>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontSize: '0.86rem', fontWeight: 600 }}>{q.label}</Typography>
                          <Typography sx={{ fontSize: '0.74rem', color: colors.muted }}>{q.hint}</Typography>
                        </Box>
                      </Box>
                    )
                  )}
                </Box>
              </Panel>
            </Box>
          </Box>

          {loading ? (
            <Alert severity="info" sx={{ mt: 2 }}>
              Refreshing…
            </Alert>
          ) : null}
        </>
      ) : null}
    </Box>
  );
}
