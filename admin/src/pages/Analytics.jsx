import { useCallback, useEffect, useState } from 'react';
import { Title } from 'react-admin';
import {
  Box,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import PaidRoundedIcon from '@mui/icons-material/PaidRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import PercentRoundedIcon from '@mui/icons-material/PercentRounded';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyBlock, ErrorBlock, LoadingBlock, PageHeader, Panel } from '../components/ui.jsx';
import { getAnalytics } from '../api.js';
import { colors } from '../theme.js';
import { formatDay, formatMoney, formatNumber, formatPageKey } from '../format.js';

const tooltipStyle = {
  backgroundColor: '#171512',
  border: '1px solid rgba(243,234,216,0.16)',
  borderRadius: 8,
  color: '#f3ead8',
  fontSize: '0.8rem',
};

const axisTick = { fill: '#8d8270', fontSize: 11 };

function MetricCard({ icon, label, value, sub }) {
  return (
    <Panel sx={{ display: 'flex', gap: 1.8, alignItems: 'flex-start', minWidth: 0 }}>
      <Box
        sx={{
          display: 'grid',
          placeItems: 'center',
          width: 42,
          height: 42,
          borderRadius: '10px',
          backgroundColor: 'rgba(242,179,61,0.12)',
          color: colors.gold,
          flexShrink: 0,
          '& svg': { fontSize: 22 },
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: colors.muted }}>
          {label}
        </Typography>
        <Typography sx={{ fontFamily: '"Anton", Impact, sans-serif', fontSize: '1.75rem', lineHeight: 1.15, mt: 0.4, color: colors.cream, whiteSpace: 'nowrap' }}>
          {value}
        </Typography>
        <Typography sx={{ fontSize: '0.74rem', color: colors.muted, mt: 0.3 }}>{sub}</Typography>
      </Box>
    </Panel>
  );
}

function ChartPanel({ title, subtitle, empty, children }) {
  return (
    <Panel sx={{ minWidth: 0 }}>
      <Typography sx={{ fontFamily: '"Anton", Impact, sans-serif', fontSize: '1.2rem', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
        {title}
      </Typography>
      {subtitle ? <Typography sx={{ color: colors.muted, fontSize: '0.8rem', mb: 1.5 }}>{subtitle}</Typography> : <Box sx={{ mb: 1.5 }} />}
      {empty ? (
        <Box sx={{ height: 250, display: 'grid', placeItems: 'center', border: `1px dashed ${colors.line}`, borderRadius: '10px', color: colors.muted, fontSize: '0.86rem', textAlign: 'center', px: 2 }}>
          {empty}
        </Box>
      ) : (
        <Box sx={{ height: 250, mx: -1 }}>{children}</Box>
      )}
    </Panel>
  );
}

export default function Analytics() {
  const [range, setRange] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    getAnalytics(range)
      .then((res) => {
        if (alive) setData(res);
      })
      .catch((e) => {
        if (alive) setError(e.message || 'Could not load analytics.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [range, tick]);

  const series = data?.series || [];
  const sum = (key) => series.reduce((total, day) => total + (Number(day[key]) || 0), 0);
  const preset = range === 7 ? data?.kpis?.d7 : range === 30 ? data?.kpis?.d30 : null;
  const revenueOre = preset ? preset.revenueOre : sum('revenueOre');
  const paidOrders = preset ? preset.paidOrders : sum('paidOrders');
  const visits = preset ? preset.visits : sum('visits');
  const productViews = sum('productViews');
  const aovOre = paidOrders > 0 ? Math.round(revenueOre / paidOrders) : 0;
  const conversion = typeof data?.conversionRate === 'number' && range !== 90
    ? data.conversionRate
    : visits > 0
      ? paidOrders / visits
      : 0;

  const hasOrders = series.some((d) => d.revenueOre > 0 || d.paidOrders > 0);
  const hasVisits = series.some((d) => d.visits > 0);
  const hasProductViews = series.some((d) => d.productViews > 0);
  const topProducts = data?.topProducts || [];
  const topPages = data?.topPages || [];
  const maxPageViews = Math.max(1, ...topPages.map((p) => p.views || 0));

  const xAxis = (
    <XAxis dataKey="day" tickFormatter={formatDay} tick={axisTick} tickLine={false} axisLine={false} minTickGap={22} tickMargin={8} />
  );
  const grid = <CartesianGrid stroke="rgba(243,234,216,0.07)" vertical={false} />;

  return (
    <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1440, mx: 'auto' }}>
      <Title title="Analytics" />
      <PageHeader
        eyebrow="Performance"
        title="Analytics"
        subtitle="Sales and visitor numbers for the shop. Revenue is booked on the day the payment succeeds, in Danish time."
        actions={
          <ToggleButtonGroup
            className="ns-range-group"
            value={range}
            exclusive
            size="small"
            onChange={(_, value) => {
              if (value) setRange(value);
            }}
            aria-label="Analytics range"
          >
            <ToggleButton value={7}>7 days</ToggleButton>
            <ToggleButton value={30}>30 days</ToggleButton>
            <ToggleButton value={90}>90 days</ToggleButton>
          </ToggleButtonGroup>
        }
      />

      <LinearProgress sx={{ height: 2, mb: 1, visibility: loading && data ? 'visible' : 'hidden', backgroundColor: 'transparent', '& .MuiLinearProgress-bar': { backgroundColor: colors.gold } }} />

      {loading && !data ? <LoadingBlock label="Loading analytics…" minHeight={360} /> : null}
      {error && !data ? <ErrorBlock message={error} onRetry={reload} /> : null}
      {error && data ? <ErrorBlock message={error} onRetry={reload} /> : null}

      {data ? (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', xl: 'repeat(4, 1fr)' }, gap: 2, mb: 1 }}>
            <MetricCard icon={<PaidRoundedIcon />} label={`Revenue · ${range} days`} value={formatMoney(revenueOre)} sub="Paid minus refunded" />
            <MetricCard icon={<ReceiptLongRoundedIcon />} label="Paid orders" value={formatNumber(paidOrders)} sub={`Average order ${formatMoney(aovOre)}`} />
            <MetricCard icon={<VisibilityRoundedIcon />} label="Visits" value={formatNumber(visits)} sub="Page views only" />
            <MetricCard icon={<PercentRoundedIcon />} label="Conversion" value={`${(conversion * 100).toFixed(2)}%`} sub="Approximate: orders ÷ page visits" />
          </Box>
          <Typography sx={{ color: colors.faint, fontSize: '0.76rem', mb: 3, px: 0.5 }}>
            Visits count page views on the public site. Product views, checkout, order confirmation pages and the admin are not counted as visits.
          </Typography>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: 2.5, mb: 2.5 }}>
            <ChartPanel title="Revenue per day" subtitle="DKK, paid orders minus refunds" empty={hasOrders ? null : 'No paid orders in this range yet.'}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  {grid}
                  {xAxis}
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={(v) => `${Math.round(Number(v) / 100)}`} />
                  <Tooltip
                    cursor={{ fill: 'rgba(243,234,216,0.05)' }}
                    contentStyle={tooltipStyle}
                    labelFormatter={(label) => formatDay(label)}
                    formatter={(value) => [formatMoney(value), 'Revenue']}
                  />
                  <Bar dataKey="revenueOre" fill="#f2b33d" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>

            <ChartPanel title="Paid orders per day" subtitle="Orders that reached paid status" empty={hasOrders ? null : 'No paid orders in this range yet.'}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  {grid}
                  {xAxis}
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} width={36} allowDecimals={false} />
                  <Tooltip
                    cursor={{ fill: 'rgba(243,234,216,0.05)' }}
                    contentStyle={tooltipStyle}
                    labelFormatter={(label) => formatDay(label)}
                    formatter={(value) => [formatNumber(value), 'Paid orders']}
                  />
                  <Bar dataKey="paidOrders" fill="#2aa363" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>

            <ChartPanel title="Visits per day" subtitle="Page views on the public site" empty={hasVisits ? null : 'No visits recorded in this range yet.'}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                  {grid}
                  {xAxis}
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    labelFormatter={(label) => formatDay(label)}
                    formatter={(value) => [formatNumber(value), 'Page visits']}
                  />
                  <Line type="monotone" dataKey="visits" stroke="#f3ead8" strokeWidth={2.4} dot={false} activeDot={{ r: 4, fill: '#f3ead8', stroke: '#0b0b0b' }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartPanel>

            <ChartPanel title="Product views per day" subtitle="Views on product pages" empty={hasProductViews ? null : 'No product views in this range yet.'}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                  {grid}
                  {xAxis}
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    labelFormatter={(label) => formatDay(label)}
                    formatter={(value) => [formatNumber(value), 'Product views']}
                  />
                  <Line type="monotone" dataKey="productViews" stroke="#e23a2e" strokeWidth={2.4} dot={false} activeDot={{ r: 4, fill: '#e23a2e', stroke: '#0b0b0b' }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartPanel>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.5fr 1fr' }, gap: 2.5, alignItems: 'start' }}>
            <Panel sx={{ p: 0, overflow: 'hidden' }}>
              <Box sx={{ px: 2.5, pt: 2.2, pb: 1.2 }}>
                <Typography sx={{ fontFamily: '"Anton", Impact, sans-serif', fontSize: '1.25rem', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                  Top products
                </Typography>
                <Typography sx={{ color: colors.muted, fontSize: '0.8rem' }}>Units sold, revenue and product page views in the last {range} days.</Typography>
              </Box>
              {topProducts.length === 0 ? (
                <Box sx={{ px: 2.5, pb: 2.5 }}>
                  <EmptyBlock title="No product sales yet" message="Top sellers appear here after the first paid orders." />
                </Box>
              ) : (
                <Box className="ns-scroll">
                  <Table size="small" sx={{ minWidth: 520 }}>
                    <TableHead>
                      <TableRow>
                        <TableCell>#</TableCell>
                        <TableCell>Product</TableCell>
                        <TableCell align="right">Units</TableCell>
                        <TableCell align="right">Revenue</TableCell>
                        <TableCell align="right">Views</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {topProducts.map((p, index) => (
                        <TableRow key={`${p.productId ?? 'x'}-${p.name}-${index}`} hover>
                          <TableCell sx={{ color: index < 3 ? colors.gold : colors.muted, fontWeight: 700, width: 40 }}>{index + 1}</TableCell>
                          <TableCell sx={{ fontWeight: 600 }}>{p.name}</TableCell>
                          <TableCell align="right">{formatNumber(p.units)}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{formatMoney(p.revenueOre)}</TableCell>
                          <TableCell align="right" sx={{ color: colors.muted }}>{formatNumber(p.views)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              )}
            </Panel>

            <Panel>
              <Typography sx={{ fontFamily: '"Anton", Impact, sans-serif', fontSize: '1.25rem', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                Top pages
              </Typography>
              <Typography sx={{ color: colors.muted, fontSize: '0.8rem', mb: 2 }}>Page views in the last {range} days.</Typography>
              {topPages.length === 0 ? (
                <EmptyBlock title="No page views yet" message="Open the public site to start counting visits." />
              ) : (
                <Box sx={{ display: 'grid', gap: 1.4 }}>
                  {topPages.slice(0, 10).map((p) => (
                    <Box key={p.key}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, mb: 0.5 }}>
                        <Typography sx={{ fontSize: '0.86rem', fontWeight: 600 }}>{formatPageKey(p.key)}</Typography>
                        <Typography sx={{ fontSize: '0.84rem', color: colors.muted }}>{formatNumber(p.views)}</Typography>
                      </Box>
                      <Box sx={{ height: 6, borderRadius: 999, backgroundColor: 'rgba(243,234,216,0.08)', overflow: 'hidden' }}>
                        <Box sx={{ height: '100%', width: `${Math.max(3, Math.round(((p.views || 0) / maxPageViews) * 100))}%`, borderRadius: 999, background: 'linear-gradient(90deg, #f2b33d, #e23a2e)' }} />
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
            </Panel>
          </Box>
        </>
      ) : null}
    </Box>
  );
}
