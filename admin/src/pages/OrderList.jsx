import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Title } from 'react-admin';
import {
  Box,
  Button,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import FilterAltOffRoundedIcon from '@mui/icons-material/FilterAltOffRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import {
  AttentionPill,
  EmptyBlock,
  ErrorBlock,
  FulfillmentChip,
  LoadingBlock,
  PageHeader,
  Panel,
  PaymentChip,
  Toast,
} from '../components/ui.jsx';
import { exportUrl, fetchList } from '../api.js';
import { colors } from '../theme.js';
import { formatDate, formatMoney, formatNumber, orderRef } from '../format.js';

export default function OrderList() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get('q') || '';
  const initialPayment = searchParams.get('paymentStatus') || '';
  const initialFulfillment = searchParams.get('fulfillmentStatus') || '';
  const initialAttention = searchParams.get('needsAttention') || '';

  const [searchInput, setSearchInput] = useState(initialQ);
  const [q, setQ] = useState(initialQ);
  const [paymentStatus, setPaymentStatus] = useState(initialPayment);
  const [fulfillmentStatus, setFulfillmentStatus] = useState(initialFulfillment);
  const [needsAttention, setNeedsAttention] = useState(initialAttention);
  const [from, setFrom] = useState(searchParams.get('from') || '');
  const [to, setTo] = useState(searchParams.get('to') || '');
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(15);
  const [sort, setSort] = useState({ field: 'createdAt', order: 'DESC' });
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [toast, setToast] = useState(null);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    try {
      const flash = sessionStorage.getItem('ns_flash');
      if (flash) {
        sessionStorage.removeItem('ns_flash');
        setToast({ severity: 'success', message: flash });
      }
    } catch {
      /* ignore storage errors */
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchInput.trim();
      setQ((current) => {
        if (current !== next) setPage(0);
        return next;
      });
    }, 320);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const filter = useMemo(
    () => ({ q, paymentStatus, fulfillmentStatus, needsAttention, from, to }),
    [q, paymentStatus, fulfillmentStatus, needsAttention, from, to]
  );

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fetchList('orders', { pagination: { page: page + 1, perPage }, sort, filter })
      .then(({ data, total: count }) => {
        if (!alive) return;
        setRows(data);
        setTotal(count);
      })
      .catch((e) => {
        if (alive) setError(e.message || 'Could not load orders.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [page, perPage, sort, filter, tick]);

  const hasFilters = Boolean(q || paymentStatus || fulfillmentStatus || needsAttention || from || to || searchInput);

  function clearFilters() {
    setSearchInput('');
    setQ('');
    setPaymentStatus('');
    setFulfillmentStatus('');
    setNeedsAttention('');
    setFrom('');
    setTo('');
    setPage(0);
    if (searchParams.toString()) setSearchParams({}, { replace: true });
  }

  function updateFilter(setter, value) {
    setter(value);
    setPage(0);
  }

  function handleSort(field) {
    setPage(0);
    setSort((current) =>
      current.field === field
        ? { field, order: current.order === 'ASC' ? 'DESC' : 'ASC' }
        : { field, order: field === 'createdAt' || field === 'totalOre' ? 'DESC' : 'ASC' }
    );
  }

  function sortCell(label, field, align = 'left') {
    const activeSort = sort.field === field;
    return (
      <TableCell align={align} sortDirection={activeSort ? sort.order.toLowerCase() : false}>
        <TableSortLabel
          active={activeSort}
          direction={activeSort ? sort.order.toLowerCase() : 'asc'}
          onClick={() => handleSort(field)}
          sx={{
            color: colors.muted,
            fontSize: '0.68rem',
            fontWeight: 700,
            letterSpacing: '0.14em',
            '&:hover': { color: colors.cream },
            '&.Mui-active': { color: colors.gold },
            '&.Mui-active .MuiTableSortLabel-icon': { color: colors.gold },
          }}
        >
          {label}
        </TableSortLabel>
      </TableCell>
    );
  }

  const exportHref = exportUrl('orders', { filter, sort });

  return (
    <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1440, mx: 'auto' }}>
      <Title title="Orders" />
      <PageHeader
        eyebrow="Sales"
        title="Orders"
        subtitle="Every checkout and paid order. Search by order number, email or name. Refunds are made in the Stripe Dashboard and appear here."
        actions={
          <>
            <Tooltip title="Refresh orders">
              <span>
                <IconButton
                  onClick={reload}
                  disabled={loading}
                  aria-label="Refresh orders"
                  sx={{ color: colors.cream, border: `1px solid ${colors.lineStrong}`, borderRadius: '999px', width: 40, height: 40 }}
                >
                  <RefreshRoundedIcon sx={{ fontSize: 19 }} />
                </IconButton>
              </span>
            </Tooltip>
            <Button component="a" href={exportHref} variant="outlined" color="secondary" startIcon={<DownloadRoundedIcon />}>
              Export CSV
            </Button>
          </>
        }
      />

      <Panel sx={{ mb: 2.5, p: { xs: 1.8, sm: 2.2 } }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
          <TextField
            placeholder="Search order ref (NS-1001), email or name…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search orders"
            sx={{ flex: '2 1 260px', minWidth: 220 }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon sx={{ fontSize: 19, color: colors.muted }} />
                  </InputAdornment>
                ),
              },
            }}
          />
          <TextField
            select
            label="Payment"
            value={paymentStatus}
            onChange={(e) => updateFilter(setPaymentStatus, e.target.value)}
            sx={{ flex: '1 1 140px', minWidth: 130 }}
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
          >
            <MenuItem value="">Any payment</MenuItem>
            <MenuItem value="pending">Pending</MenuItem>
            <MenuItem value="paid">Paid</MenuItem>
            <MenuItem value="refunded">Refunded</MenuItem>
            <MenuItem value="expired">Expired</MenuItem>
            <MenuItem value="failed">Failed</MenuItem>
          </TextField>
          <TextField
            select
            label="Fulfilment"
            value={fulfillmentStatus}
            onChange={(e) => updateFilter(setFulfillmentStatus, e.target.value)}
            sx={{ flex: '1 1 140px', minWidth: 130 }}
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
          >
            <MenuItem value="">Any status</MenuItem>
            <MenuItem value="unfulfilled">Unfulfilled</MenuItem>
            <MenuItem value="shipped">Shipped</MenuItem>
          </TextField>
          <TextField
            select
            label="Attention"
            value={needsAttention}
            onChange={(e) => updateFilter(setNeedsAttention, e.target.value)}
            sx={{ flex: '1 1 150px', minWidth: 140 }}
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
          >
            <MenuItem value="">All orders</MenuItem>
            <MenuItem value="true">Needs attention</MenuItem>
            <MenuItem value="false">No flag</MenuItem>
          </TextField>
          <Button
            variant="outlined"
            color="secondary"
            onClick={clearFilters}
            disabled={!hasFilters}
            startIcon={<FilterAltOffRoundedIcon />}
            sx={{ whiteSpace: 'nowrap' }}
          >
            Clear
          </Button>
        </Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', mt: 1.5 }}>
          <TextField
            label="Created from"
            type="date"
            value={from}
            onChange={(e) => updateFilter(setFrom, e.target.value)}
            sx={{ width: 175 }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="Created to"
            type="date"
            value={to}
            onChange={(e) => updateFilter(setTo, e.target.value)}
            sx={{ width: 175 }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <Typography sx={{ color: colors.faint, fontSize: '0.76rem', ml: { sm: 1 } }}>
            Dates use Danish time (Europe/Copenhagen). Export CSV uses the same filters.
          </Typography>
        </Box>
      </Panel>

      {error ? <ErrorBlock message={error} onRetry={reload} /> : null}

      <Box className="ns-table-wrap" sx={{ position: 'relative' }}>
        <LinearProgress sx={{ height: 2, visibility: loading ? 'visible' : 'hidden', backgroundColor: 'transparent', '& .MuiLinearProgress-bar': { backgroundColor: colors.gold } }} />
        {loading && rows.length === 0 ? (
          <LoadingBlock label="Loading orders…" minHeight={320} />
        ) : !loading && rows.length === 0 ? (
          <Box sx={{ p: 3 }}>
            <EmptyBlock
              icon={<ReceiptLongRoundedIcon />}
              title={hasFilters ? 'No orders match these filters' : 'No orders yet'}
              message={
                hasFilters
                  ? 'Try a wider date range or clear the filters.'
                  : 'When a customer starts checkout or pays by card, the order appears here.'
              }
              action={
                hasFilters ? (
                  <Button variant="outlined" color="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : null
              }
            />
          </Box>
        ) : (
          <>
            <Box className="ns-scroll">
              <Table sx={{ minWidth: 1020 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Order</TableCell>
                    {sortCell('Date', 'createdAt')}
                    {sortCell('Customer', 'name')}
                    <TableCell align="center">Items</TableCell>
                    {sortCell('Total', 'totalOre', 'right')}
                    {sortCell('Payment', 'paymentStatus')}
                    {sortCell('Fulfilment', 'fulfillmentStatus')}
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody sx={{ opacity: loading ? 0.55 : 1, transition: 'opacity 0.15s ease' }}>
                  {rows.map((o) => (
                    <TableRow
                      key={o.id}
                      hover
                      className="ns-row-clickable"
                      onClick={() => navigate(`/orders/${o.id}/show`)}
                    >
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                          <Typography
                            component={Link}
                            to={`/orders/${o.id}/show`}
                            onClick={(e) => e.stopPropagation()}
                            sx={{ color: colors.gold, fontWeight: 700, fontSize: '0.88rem', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                          >
                            {orderRef(o)}
                          </Typography>
                          {o.needsAttention ? (
                            <Tooltip title="This order needs attention">
                              <span>
                                <AttentionPill label="Attention" />
                              </span>
                            </Tooltip>
                          ) : null}
                        </Box>
                      </TableCell>
                      <TableCell sx={{ color: colors.muted, fontSize: '0.82rem', whiteSpace: 'nowrap' }}>{formatDate(o.createdAt)}</TableCell>
                      <TableCell>
                        <Typography sx={{ fontSize: '0.88rem', fontWeight: 600, color: colors.cream }}>{o.name || '—'}</Typography>
                        <Typography sx={{ fontSize: '0.76rem', color: colors.muted }}>{o.email || '—'}</Typography>
                      </TableCell>
                      <TableCell align="center" sx={{ color: colors.muted }}>{formatNumber(o.itemCount)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: 'nowrap', fontSize: '0.9rem' }}>{formatMoney(o.totalOre)}</TableCell>
                      <TableCell>
                        <PaymentChip status={o.paymentStatus} />
                      </TableCell>
                      <TableCell>
                        <FulfillmentChip status={o.fulfillmentStatus} />
                      </TableCell>
                      <TableCell align="right">
                        <ChevronRightRoundedIcon sx={{ color: colors.faint, fontSize: 20 }} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
            <TablePagination
              component="div"
              count={total}
              page={Math.min(page, Math.max(0, Math.ceil(total / perPage) - 1))}
              rowsPerPage={perPage}
              onPageChange={(_, nextPage) => setPage(nextPage)}
              onRowsPerPageChange={(e) => {
                setPerPage(parseInt(e.target.value, 10));
                setPage(0);
              }}
              rowsPerPageOptions={[15, 30, 60]}
              labelRowsPerPage="Rows"
              labelDisplayedRows={({ from: a, to: b, count }) => `${a}–${b} of ${count}`}
              sx={{ color: colors.muted, borderTop: `1px solid ${colors.line}`, '& .MuiTablePagination-selectIcon': { color: colors.muted } }}
            />
          </>
        )}
      </Box>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Box>
  );
}
